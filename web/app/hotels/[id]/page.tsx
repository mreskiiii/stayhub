import { StayDetail } from '@/components/stay-detail';
export default async function HotelPage({ params }: { params: Promise<{ id: string }> }) {
  return <StayDetail id={(await params).id} />;
}
