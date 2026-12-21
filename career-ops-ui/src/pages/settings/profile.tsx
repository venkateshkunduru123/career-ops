// Settings → Profile: every setting of config/profile.yml as a form.
import { LinkButton } from '../../components/ui.tsx';
import { ConfigPage } from './config/form.tsx';
import { PROFILE_NOTES, profileTabs } from './config/profile-schema.tsx';

export default function ProfileSettings() {
  return (
    <ConfigPage
      kind="profile"
      fileId="profile"
      basePath="/settings/profile"
      title="Profile"
      description="Who you are, what you are aiming for and how career-ops should work for you. Every workflow reads this file. Saving changes only the settings you edited; the rest of the file, comments included, stays as it is."
      tabs={profileTabs}
      advancedNotes={PROFILE_NOTES}
      actions={<LinkButton size="sm" to="/settings/file/targeting">Targeting & narrative</LinkButton>}
      missing={<>Your profile holds your name and contact details, target roles, pay expectations, location and output preferences. Creating it copies career-ops' example, which you then replace with your own details here.</>}
    />
  );
}
