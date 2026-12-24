import { BRAND, LIMITS } from '@touchgrass/shared';

/**
 * The legal pages (D-163). The wording describes what the product actually does; a lawyer reviews it before
 * launch (LAUNCH_CHECKLIST §1) and edits it here. Company details come from the environment so one build
 * serves every deployment. English is the binding version.
 */
export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalDocument {
  title: string;
  updated: string;
  intro: string;
  sections: LegalSection[];
}

export interface CompanyDetails {
  entity: string;
  address: string | null;
  supportEmail: string | null;
  supportPhone: string | null;
  grievanceName: string | null;
  grievanceEmail: string | null;
}

/** Read per request: the pages are dynamic. Empty values count as unset. */
export function companyDetails(
  env: Record<string, string | undefined> = process.env,
): CompanyDetails {
  const v = (key: string): string | null => {
    const value = env[key]?.trim();
    return value ? value : null;
  };
  const supportEmail = v('SUPPORT_EMAIL');
  return {
    entity: v('LEGAL_ENTITY_NAME') ?? BRAND.name,
    address: v('LEGAL_ADDRESS'),
    supportEmail,
    supportPhone: v('SUPPORT_PHONE'),
    grievanceName: v('GRIEVANCE_OFFICER_NAME'),
    grievanceEmail: v('GRIEVANCE_OFFICER_EMAIL') ?? supportEmail,
  };
}

const UPDATED = '24 December 2026';
/**
 * The privacy policy gained the website waitlist (D-169), then (launch review, docs/STORE_REVIEW_SWEEP.md) the
 * production processors, stored contact hashes, trusted contacts, gender, email and the sign-up selfie.
 */
const PRIVACY_UPDATED = '24 December 2026';

export function privacyPolicy(c: CompanyDetails): LegalDocument {
  const grace = LIMITS.account.deletionGraceDays;
  const contact = c.grievanceEmail ?? c.supportEmail ?? 'the contact page';
  return {
    title: 'Privacy policy',
    updated: PRIVACY_UPDATED,
    intro: `${c.entity} ("we") runs ${BRAND.name}, an app for meeting people in person. This policy explains what we collect, why, who processes it for us, how long we keep it and the rights you have under India's Digital Personal Data Protection Act, 2023.`,
    sections: [
      {
        heading: 'What we collect',
        paragraphs: [
          'Your phone number, to sign you in with a one-time code that Google Firebase sends and checks for us.',
          'Your profile: display name, birthday (to confirm you are 18 or older), gender if you give it (it decides who can join women-only and men-only plans), pronouns, bio, photos, interests and the neighbourhood you choose.',
          'An email address, only if you add one, for receipts and account messages.',
          'What you do in the app: plans you create or join, check-ins, messages, comments, stories, photos in Lore, ratings, reports and squad connections.',
          'Location: your approximate area to show nearby plans; your precise location only when you check in at a venue or choose to share live location with trusted contacts.',
          'Contacts, only if you allow it: your phone turns each number into a one-way code (a hash) before upload, and names and other contact details never leave your phone. We store these codes only after sealing them again with a secret key of ours, so they cannot be turned back into numbers, and use them to suggest friends who are here or join later, and to suggest you to people who have your number. Each new sync replaces the previous set; we delete them 180 days after your last sync, when you press Remove uploaded contacts in Settings → Privacy, or with your account.',
          'Trusted contacts you add: their name and phone number, used only to alert them when you start SOS or share live location with them.',
          'A verification selfie when you sign up (and if you verify again later). A reviewer compares it with your profile photos; it is deleted once reviewed, and within a day if you never submit it.',
          'Payments for paid plans: our payment partner, Cashfree Payments, handles card, UPI and bank details; we keep the amount, status and receipt. Hosts who sell tickets share payout details (bank account or UPI ID, and PAN) so Cashfree can verify them and pay them.',
          'Device and diagnostics: a push notification token, crash reports and product analytics that carry no names, messages or contact details.',
        ],
      },
      {
        heading: 'Why we use it',
        paragraphs: [
          'To run the service: sign-in, showing and joining plans, chat, payments, refunds and host payouts.',
          'To keep people safe: age checks, verification, moderation of reported or flagged content, blocking, SOS alerts and live location you start.',
          'To improve the app with aggregated, de-identified analytics.',
          'We do not sell your data and do not use it for third-party advertising.',
        ],
      },
      {
        heading: 'Who sees what',
        paragraphs: [
          'Other members see your public profile. Plans, stories and Lore follow the audience you or the host pick. Exact locations of mystery plans are revealed only to confirmed attendees, close to the start.',
          'If you start SOS or share live location, the trusted contacts you chose get your name and location for that time.',
          'Processors that act on our behalf under contract: Railway (hosting and photo storage), Supabase (database), Google Firebase (sign-in codes), Google Cloud Vision (automatic screening of uploaded photos for nudity and violence), Google Maps (places and addresses), Brevo (email), Expo (push notifications), Cashfree Payments (payments and host payouts) and Sentry (crash reports).',
          'Some of these processors store or process data outside India. We use only processors bound by contract to protect it, and never send data to a country the Government of India has restricted.',
          'We disclose data to authorities only when Indian law requires it.',
        ],
      },
      {
        heading: 'How long we keep it',
        paragraphs: [
          'Stories disappear after 24 hours and their files are deleted shortly after.',
          `Lore albums close ${String(LIMITS.lore.availableDays)} days after their plan ends, and their photos are deleted then.`,
          'Live location points are deleted within 24 hours.',
          'Contact hashes are replaced on every sync and deleted 180 days after the last sync, when you remove them in Settings, or with your account.',
          'Verification selfies are deleted after review.',
          `When you delete your account it is hidden at once and permanently erased after ${String(grace)} days, unless you sign in again before then to cancel.`,
          'Payment and tax records are kept for as long as Indian tax law requires. Records of bans and safety actions are kept so a removed person cannot simply return.',
        ],
      },
      {
        heading: 'The website waitlist',
        paragraphs: [
          `If you join the waitlist on our website without an account, we keep the name, mobile number and/or email, city and the optional note you give us, only to send you an invite code when there is room (by email if you gave one, or by our team reaching out to you) and to see which cities to open next. Only our team sees it. We delete it when you ask us at ${contact}, or once it is no longer needed for that purpose.`,
        ],
      },
      {
        heading: 'Your rights',
        paragraphs: [
          'Download a copy of your data: Settings, then Account, then Export my data.',
          'Correct your data: edit your profile at any time.',
          'Delete your account: Settings, then Account, then Delete account, or follow the steps at /delete-account.',
          'Withdraw consent for contacts, location or notifications at any time in your phone settings or the app.',
          `Raise a grievance with our Grievance Officer at ${contact}. If you are not satisfied with our response you may complain to the Data Protection Board of India.`,
        ],
      },
      {
        heading: 'Children',
        paragraphs: [
          `${BRAND.name} is only for people aged 18 and over. We refuse sign-up below that age and remove accounts we learn belong to minors.`,
        ],
      },
      {
        heading: 'Changes',
        paragraphs: [
          'We will tell you in the app before material changes take effect. The date at the top shows the latest version.',
        ],
      },
    ],
  };
}

export function termsOfUse(c: CompanyDetails): LegalDocument {
  return {
    title: 'Terms of use',
    updated: UPDATED,
    intro: `These terms are an agreement between you and ${c.entity} for using ${BRAND.name}. By creating an account you accept them and the privacy policy.`,
    sections: [
      {
        heading: 'Who can use it',
        paragraphs: [
          'You must be 18 or older and able to enter a binding contract under Indian law.',
          'One account per person, with your own phone number and real photos of yourself.',
        ],
      },
      {
        heading: 'Community rules',
        paragraphs: [
          'Be kind and respectful. No harassment, hate, threats, sexual content, spam, scams or selling.',
          'Show up when you say you will. Repeated no-shows lower your reliability and can limit joining plans for a while.',
          'Meet in public places and look after each other. Use blocking, reporting and the safety tools whenever something feels wrong.',
          'We may hold, remove or limit content and warn, mute, suspend or ban accounts that break these rules.',
          'There is no tolerance for objectionable content or abusive users. Anyone can report a person, message, plan, story or photo from the app; we review reports within 24 hours, remove the content and remove the people who posted it.',
        ],
      },
      {
        heading: 'Child safety',
        paragraphs: [
          `${BRAND.name} is for adults only. We have zero tolerance for child sexual abuse and exploitation (CSAE) and child sexual abuse material (CSAM): no content, message, plan or behaviour that sexualises, grooms, endangers or exploits a minor is allowed.`,
          'Report anything like this from the app (on the person, message, plan, story or photo) or by writing to our Grievance Officer. We remove it, ban the accounts involved, keep the evidence the law requires and report it to the authorities, including the National Cybercrime Reporting Portal (cybercrime.gov.in) and the National Center for Missing and Exploited Children (NCMEC).',
          'We comply with the child safety laws that apply to us, including the Protection of Children from Sexual Offences Act, 2012 and the Information Technology Act, 2000. Our Grievance Officer, named on the contact page, is our point of contact for child safety.',
        ],
      },
      {
        heading: 'Hosts',
        paragraphs: [
          'Hosts are responsible for the plans they create: accurate details, a safe and lawful venue, and being there.',
          'Selling tickets requires an approved host application and completed payout KYC with our payment partner.',
          `For paid plans we charge a platform fee on each ticket, shown before you publish; GST applies to that fee. Host payouts are sent after the plan ends, less refunds.`,
        ],
      },
      {
        heading: 'Paid plans and refunds',
        paragraphs: [
          'Ticket prices include taxes. Payment is confirmed only when our payment partner confirms it.',
          'Refunds follow the policy shown on the plan when you cancel, and are always full when a host cancels. See the refund policy for details.',
        ],
      },
      {
        heading: 'Meeting people',
        paragraphs: [
          `${BRAND.name} helps people find and join in-person plans; we do not run the plans or vet every person or venue. Use your judgement and the safety features. To the extent the law allows, we are not liable for what happens at a plan; nothing here limits liability that cannot be limited under Indian law.`,
        ],
      },
      {
        heading: 'Your content',
        paragraphs: [
          'You own what you post. You give us a licence to store, show and process it to run the service, which ends when you delete it or your account (copies may remain briefly in backups).',
        ],
      },
      {
        heading: 'Ending your account',
        paragraphs: [
          'You can delete your account at any time. We may suspend or end accounts that break these terms or the law, with a way to appeal through the grievance contact.',
        ],
      },
      {
        heading: 'Law and disputes',
        paragraphs: [
          'These terms are governed by the laws of India. Courts in Hyderabad, Telangana have jurisdiction, subject to any consumer rights you have where you live.',
        ],
      },
    ],
  };
}

export function refundPolicy(c: CompanyDetails): LegalDocument {
  return {
    title: 'Refund and cancellation policy',
    updated: UPDATED,
    intro: `How cancellations and refunds work for paid plans on ${BRAND.name}, operated by ${c.entity}.`,
    sections: [
      {
        heading: 'If you cancel',
        paragraphs: [
          'Each paid plan shows its refund policy before you pay. By default you get a full refund if you cancel at least 24 hours before the start.',
          'Hosts may choose a partial refund or no refund, with a cut-off of up to 7 days before the start. The policy shown when you cancel is the one that applies, and the app tells you the exact amount before you confirm.',
        ],
      },
      {
        heading: 'If the host cancels',
        paragraphs: ['You always get a full refund.'],
      },
      {
        heading: 'Other cases',
        paragraphs: [
          'If a payment goes through after your seat hold expired and no seat is free, or you are charged twice, the extra payment is refunded in full automatically.',
          'Free entries from passes or credits are returned as a pass or credit, not money.',
        ],
      },
      {
        heading: 'How long it takes',
        paragraphs: [
          'Refunds go back to the original payment method through our payment partner, Cashfree Payments, usually within 5 to 7 working days depending on your bank.',
          `Questions about a payment: ${c.supportEmail ?? 'see the contact page'}.`,
        ],
      },
    ],
  };
}

/** Updated when the pricing and delivery pages were added for the payment partner's review (D-236). */
const COMMERCE_UPDATED = '15 December 2026';

/** What things cost (payment partner requirement, D-236). Fees come from the shared defaults. */
export function pricingPage(c: CompanyDetails): LegalDocument {
  const fee = LIMITS.payments.defaultPlatformFeeBps / 100;
  const gst = LIMITS.payments.gstBps / 100;
  return {
    title: 'Pricing',
    updated: COMMERCE_UPDATED,
    intro: `${BRAND.name}, operated by ${c.entity}, is free to download and free to use. You only pay when you choose to join a paid plan.`,
    sections: [
      {
        heading: 'For members',
        paragraphs: [
          'Creating an account, browsing plans, joining free plans, chatting with your squad and using the safety tools cost nothing. There is no subscription.',
          'Paid plans (for example a pottery class, a guided trek or a workshop) have a ticket price set by the host, shown in Indian rupees (₹) on the plan before you pay. The price includes all taxes; there are no booking or convenience fees on top.',
          'Ticket prices on paid plans typically range from ₹99 to ₹5,000 per person, depending on the activity, venue and what is included.',
        ],
      },
      {
        heading: 'For hosts',
        paragraphs: [
          'Hosting free plans is free.',
          `For paid plans, ${BRAND.name} keeps a platform fee of ${String(fee)}% of each ticket sold, plus ${String(gst)}% GST on that fee. The host receives the rest. The exact fee is shown before a paid plan is published and on every payout statement.`,
          'Host earnings are paid to the bank account or UPI ID the host has verified with our payment partner, Cashfree Payments, after the plan has taken place. See the terms of use for details.',
        ],
      },
      {
        heading: 'Payments',
        paragraphs: [
          'Payments are processed securely by Cashfree Payments. You can pay with UPI, debit or credit cards, net banking and supported wallets.',
          'Cancellations and refunds follow the refund and cancellation policy.',
        ],
      },
    ],
  };
}

/** How a ticket is delivered: digital service, nothing is shipped (payment partner requirement, D-236). */
export function deliveryPolicy(c: CompanyDetails): LegalDocument {
  const contact = c.supportEmail ?? 'the contact page';
  return {
    title: 'Shipping and delivery policy',
    updated: COMMERCE_UPDATED,
    intro: `${BRAND.name}, operated by ${c.entity}, sells tickets to in-person plans. Nothing physical is shipped: your ticket is delivered digitally in the app.`,
    sections: [
      {
        heading: 'How your ticket is delivered',
        paragraphs: [
          'After your payment is confirmed by our payment partner, your seat is confirmed instantly and your ticket appears in the app under Plans, usually within a minute. You also receive a notification and an email receipt if you have added an email address.',
          'Your ticket is a check-in code in the app. Show it at the venue on the day of the plan; there is nothing to print and no physical delivery.',
        ],
      },
      {
        heading: 'When the service is delivered',
        paragraphs: [
          'The service is the in-person plan itself, delivered on the date, time and place shown on the plan. The exact spot of mystery plans is shown in the app before the start, as described on the plan.',
          'If the host changes the time or place, you are notified in the app straight away and can cancel under the refund policy.',
        ],
      },
      {
        heading: 'If something goes wrong',
        paragraphs: [
          'If you were charged but do not see your ticket within 1 hour, write to us with the payment reference and we will confirm your seat or refund you in full.',
          'If the plan does not take place, you are refunded in full as described in the refund and cancellation policy.',
          `Contact: ${contact}${c.supportPhone ? `, ${c.supportPhone}` : ''}.`,
        ],
      },
    ],
  };
}
