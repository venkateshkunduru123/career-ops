// CV & documents: generated files, your CV, pre-send checks, templates, voice.
import { Route, Routes } from 'react-router';
import { ChecksPage } from './documents/checks.tsx';
import { CvPage } from './documents/cv.tsx';
import { GeneratedPage, ViewPage } from './documents/generated.tsx';
import { TemplatesPage } from './documents/templates.tsx';
import { VoicePage } from './documents/voice.tsx';

export default function DocumentsPage() {
  return (
    <Routes>
      <Route index element={<GeneratedPage />} />
      <Route path="cv" element={<CvPage />} />
      <Route path="checks" element={<ChecksPage />} />
      <Route path="templates" element={<TemplatesPage />} />
      <Route path="voice" element={<VoicePage />} />
      <Route path="view" element={<ViewPage />} />
    </Routes>
  );
}
