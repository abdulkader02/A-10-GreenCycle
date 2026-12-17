import { OperatorRequestDetailClient } from "./operator-request-detail-client";

export default async function OperatorRequestDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OperatorRequestDetailClient id={id} />;
}
