import type { Metadata } from 'next';
import { UploadPageClient } from './_components/upload-page-client';

export const metadata: Metadata = {
  title: 'Protocolo',
};

export default function UploadPage() {
  return <UploadPageClient />;
}
