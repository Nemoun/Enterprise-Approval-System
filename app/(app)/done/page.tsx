import { AssignmentList } from "@/components/travel/AssignmentList";

export default async function DonePage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  return <AssignmentList done={true} page={(await searchParams).page} />;
}
