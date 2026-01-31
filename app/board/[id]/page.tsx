import { BoardEditor } from "@/components/board/board-editor"

interface BoardPageProps {
  params: {
    id: string
  }
}

export default function BoardPage({ params }: BoardPageProps) {
  return <BoardEditor boardId={params.id} />
}
