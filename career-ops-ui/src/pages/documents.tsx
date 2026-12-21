// Pre-send checks and your writing voice. The CV editor, templates and
// generated files are in the main career-ops web UI.
import { Route, Routes } from 'react-router';
import { ChecksPage } from './documents/checks.tsx';
import { VoicePage } from './documents/voice.tsx';

export default function DocumentsPage() {
  return (
    <Routes>
      <Route index element={<ChecksPage />} />
      <Route path="voice" element={<VoicePage />} />
    </Routes>
  );
}
