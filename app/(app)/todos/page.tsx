import { AssignmentList } from "@/components/travel/AssignmentList";

export default async function TodoPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  return <AssignmentList done={false} page={(await searchParams).page} />;
}
