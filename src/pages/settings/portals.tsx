// Settings → Scanner configuration: every setting of portals.yml as a form.
import { LinkButton } from '../../components/ui.tsx';
import { ConfigPage } from './config/form.tsx';
import { PORTALS_NOTES, portalsTabs } from './config/portals-schema.tsx';

export default function PortalsSettings() {
  return (
    <ConfigPage
      kind="portals"
      fileId="portals"
      basePath="/settings/portals"
      title="Scanner configuration"
      description="Which job titles, places and companies the scanner looks for. Saving changes only what you edited: the long, commented portals.yml file keeps its comments, order and layout."
      tabs={portalsTabs}
      advancedNotes={PORTALS_NOTES}
      actions={<LinkButton size="sm" to="/scan">Open the scanner</LinkButton>}
      missing={<>The scanner configuration lists your title keywords, location rules and the companies whose careers pages are checked. Creating it copies career-ops' example with its pre-configured companies, which you then tune here.</>}
    />
  );
}
