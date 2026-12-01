import { CrewsList } from '../../../components/CrewsList';
import { Screen } from '../../../components/ui';

/** Crews (F-ENG-02): yours (including invites and requests) and open crews in your city. */
export default function CrewsScreen() {
  return (
    <Screen testID="crews-screen">
      <CrewsList />
    </Screen>
  );
}
