-- Cashfree and manual host payouts (D-236). With Cashfree every ticket is collected into the platform's account
-- and an admin pays each host by bank transfer or UPI within `payout_due_hours` of the plan ending, recording the
-- bank reference (UTR). Razorpay Route payouts (`method = 'route'`) keep their flow.

-- Cashfree's checkout needs the order's payment session id (the JS SDK opens checkout with it).
ALTER TABLE payments ADD COLUMN provider_session_id text;

-- `easy_split`: Cashfree Easy Split sends each payment's host share to the host's vendor account (split after
-- payment), Cashfree settles it; the payout is paid when the vendor settlement webhook arrives.
ALTER TABLE payouts ADD COLUMN method text NOT NULL DEFAULT 'route' CHECK (method IN ('route', 'manual', 'easy_split'));
-- Manual payouts: scheduled (frozen, not due yet) → due → paid, or on hold. Easy Split: scheduled → settling → paid.
ALTER TABLE payouts DROP CONSTRAINT payouts_status_check;
ALTER TABLE payouts ADD CONSTRAINT payouts_status_check
  CHECK (status IN ('pending', 'scheduled', 'due', 'settling', 'on_hold', 'processing', 'paid', 'failed'));
-- Why an Easy Split payout fell back to a manual transfer (VENDOR_NOT_ACTIVE, SPLIT_FAILED, UNSPLITTABLE); shown
-- to admins as an alert until the payout is paid.
ALTER TABLE payouts ADD COLUMN fallback_reason text;
-- Cashfree's vendor settlement that paid it.
ALTER TABLE payouts ADD COLUMN settlement_id text;
ALTER TABLE payouts ADD COLUMN due_at timestamptz;
-- Why an admin held it (hold reason ADMIN_HOLD), shown to finance.
ALTER TABLE payouts ADD COLUMN hold_note text CHECK (hold_note IS NULL OR length(hold_note) <= 500);
-- The transfer an admin recorded: bank reference (UTR), the day it was sent, an optional note, who.
ALTER TABLE payouts ADD COLUMN paid_reference text CHECK (paid_reference IS NULL OR length(paid_reference) <= 40);
ALTER TABLE payouts ADD COLUMN paid_on date;
ALTER TABLE payouts ADD COLUMN paid_note text CHECK (paid_note IS NULL OR length(paid_note) <= 500);
ALTER TABLE payouts ADD COLUMN marked_paid_by_user_id uuid REFERENCES users (id) ON DELETE SET NULL;
-- Refunds after an earlier payout was sent, taken off this one (`net_paise` is what is sent, after this).
ALTER TABLE payouts ADD COLUMN carry_over_paise integer NOT NULL DEFAULT 0 CHECK (carry_over_paise >= 0);
-- The host got the "scheduled" notice (once).
ALTER TABLE payouts ADD COLUMN scheduled_notified_at timestamptz;
-- The finance console's "to pay" list and the hourly due sweep: unpaid manual payouts by due time.
CREATE INDEX payouts_manual_due_idx ON payouts (due_at, id) WHERE method IN ('manual', 'easy_split') AND status IN ('scheduled', 'due', 'settling', 'on_hold');
-- Period summaries: paid payouts by when they were paid.
CREATE INDEX payouts_paid_at_idx ON payouts (paid_at) WHERE status = 'paid';

-- Where a host wants manual payouts sent. The account number / UPI ID is sealed (AES-256-GCM with
-- PAYOUT_DETAILS_KEY); only the last four characters and the IFSC are kept in the clear.
CREATE TABLE host_payout_details (
  user_id uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('bank', 'upi')),
  holder_name text NOT NULL CHECK (length(holder_name) BETWEEN 1 AND 100),
  sealed text NOT NULL,
  last4 text NOT NULL CHECK (length(last4) <= 4),
  ifsc text CHECK (ifsc IS NULL OR ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  -- Contact email Cashfree's vendor onboarding needs (Easy Split only).
  email text CHECK (email IS NULL OR length(email) <= 254),
  -- Cashfree Easy Split vendor for this host (our reference id) and its status from the vendor webhooks.
  vendor_id text UNIQUE,
  vendor_status text CHECK (vendor_status IS NULL OR vendor_status IN ('pending', 'active', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'bank') = (ifsc IS NOT NULL))
);
CREATE TRIGGER host_payout_details_updated_at BEFORE UPDATE ON host_payout_details FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Money a host owes back: a refund settled after their payout for that plan was sent. What is still owed is the
-- sum of these minus `payouts.carry_over_paise` of the host's manual payouts (each new payout reserves what it
-- takes off, so recomputing an unsent payout gives its reservation back).
CREATE TABLE payout_carry_overs (
  id uuid PRIMARY KEY DEFAULT uuid_v7(),
  host_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  source_payout_id uuid NOT NULL REFERENCES payouts (id) ON DELETE CASCADE,
  refund_id uuid REFERENCES refunds (id) ON DELETE SET NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
-- One entry per refund (a redelivered webhook cannot charge the host twice).
CREATE UNIQUE INDEX payout_carry_overs_refund_idx ON payout_carry_overs (refund_id) WHERE refund_id IS NOT NULL;
-- A host's balance, and what one payout already clawed back.
CREATE INDEX payout_carry_overs_host_idx ON payout_carry_overs (host_user_id);
CREATE INDEX payout_carry_overs_source_idx ON payout_carry_overs (source_payout_id);
-- Easy Split settlements arrive per vendor: the host's payouts still settling.
CREATE INDEX payouts_settling_idx ON payouts (host_user_id) WHERE status = 'settling';

-- Easy Split, fully automatic (D-236): each paid seat's host share is split to the host's Cashfree vendor minutes
-- after the payment (split after payment, inside the account's order split delay); Cashfree holds it (Defer
-- Settlement) until the plan ends + payout_due_hours, when we make it eligible for settlement (or take a no-show's
-- share back from the vendor). One row per payment.
CREATE TABLE payment_splits (
  payment_id uuid PRIMARY KEY REFERENCES payments (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  host_user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  vendor_id text NOT NULL,
  provider_order_id text NOT NULL,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  status text NOT NULL CHECK (status IN ('pending', 'failed', 'split', 'expired', 'released', 'debited')),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL,
  -- Cashfree's order split delay after the payment: unsplit by then, the money stays with the platform (manual).
  deadline_at timestamptz NOT NULL,
  last_error text,
  split_at timestamptz,
  released_at timestamptz,
  -- Taken back from the vendor (no-show seat), in paise.
  debited_paise integer NOT NULL DEFAULT 0 CHECK (debited_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- The split worker: what to try next.
CREATE INDEX payment_splits_due_idx ON payment_splits (next_attempt_at) WHERE status IN ('pending', 'failed');
CREATE INDEX payment_splits_event_idx ON payment_splits (event_id);
CREATE TRIGGER payment_splits_updated_at BEFORE UPDATE ON payment_splits FOR EACH ROW EXECUTE FUNCTION set_updated_at();
-- When an Easy Split payout was released to Cashfree (settlement webhooks after this pay it).
ALTER TABLE payouts ADD COLUMN released_at timestamptz;
-- The part of a payout Easy Split could not carry, which an admin sends by hand.
ALTER TABLE payouts ADD COLUMN manual_paise integer NOT NULL DEFAULT 0 CHECK (manual_paise >= 0);
