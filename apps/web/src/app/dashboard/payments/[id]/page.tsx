import { PaymentDetailClient } from "./payment-detail-client";

export default async function CustomerPaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PaymentDetailClient id={id} />;
}
