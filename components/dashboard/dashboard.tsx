"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Textarea } from "@/components/ui/textarea"
import { Plus, LogOut } from "lucide-react"
import { BoardCard } from "./board-card"
import { supabase, type Board } from "@/lib/supabase"
import { signOut, getCurrentUser } from "@/lib/auth"
import { useRouter } from "next/navigation"
import { Database } from "lucide-react" // Declared the Database variable here
import { ThemeToggle } from "@/components/theme-toggle"

type BoardWithCounts = Board & {
  table_count?: number
  relationship_count?: number
}

export function Dashboard() {
  const [boards, setBoards] = useState<BoardWithCounts[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  const [newBoardName, setNewBoardName] = useState("")
  const [newBoardDescription, setNewBoardDescription] = useState("")
  const [user, setUser] = useState<any>(null)
  const router = useRouter()

  useEffect(() => {
    checkUser()
    loadBoards()
  }, [])

  const checkUser = async () => {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      router.push("/")
    } else {
      setUser(currentUser)
    }
  }

  const loadBoards = async () => {
    try {
      const { data, error } = await supabase
        .from("boards")
        .select(`
          *,
          schema_tables(count),
          table_relationships(count)
        `)
        .order("updated_at", { ascending: false })

      if (error) throw error

      const boardsWithCounts =
        data?.map((board) => ({
          ...board,
          table_count: board.schema_tables?.[0]?.count || 0,
          relationship_count: board.table_relationships?.[0]?.count || 0,
        })) || []

      setBoards(boardsWithCounts)
    } catch (error) {
      console.error("Error loading boards:", error)
    } finally {
      setLoading(false)
    }
  }

  const createBoard = async () => {
    if (!newBoardName.trim()) return

    try {
      const { data, error } = await supabase
        .from("boards")
        .insert({
          name: newBoardName.trim(),
          description: newBoardDescription.trim() || null,
          user_id: user.id,
        })
        .select()
        .single()

      if (error) throw error

      setBoards([{ ...data, table_count: 0, relationship_count: 0 }, ...boards])
      setNewBoardName("")
      setNewBoardDescription("")
      setShowCreateDialog(false)
    } catch (error) {
      console.error("Error creating board:", error)
    }
  }

  const deleteBoard = async (boardId: string) => {
    if (!confirm("Are you sure you want to delete this board? This action cannot be undone.")) {
      return
    }

    try {
      const { error } = await supabase.from("boards").delete().eq("id", boardId)

      if (error) throw error

      setBoards(boards.filter((board) => board.id !== boardId))
    } catch (error) {
      console.error("Error deleting board:", error)
    }
  }

  const updateBoardName = async (boardId: string, name: string) => {
    try {
      const { error } = await supabase
        .from("boards")
        .update({ name, updated_at: new Date().toISOString() })
        .eq("id", boardId)

      if (error) throw error

      setBoards(
        boards.map((board) =>
          board.id === boardId ? { ...board, name, updated_at: new Date().toISOString() } : board,
        ),
      )
    } catch (error) {
      console.error("Error updating board name:", error)
    }
  }

  const handleSignOut = async () => {
    await signOut()
    router.push("/")
  }

  const editBoard = (boardId: string) => {
    router.push(`/board/${boardId}`)
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-indigo-600"></div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <header className="bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <h1 className="text-xl font-bold text-indigo-600 dark:text-indigo-400">Schema Designer</h1>
            <div className="flex items-center space-x-4">
              <span className="text-sm text-gray-600 dark:text-gray-300">Welcome, {user?.email}</span>
              <ThemeToggle />
              <Button
                variant="outline"
                onClick={handleSignOut}
                className="bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 border-gray-300 dark:border-gray-600"
              >
                <LogOut className="h-4 w-4 mr-2" />
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Your Boards</h2>
            <p className="text-gray-600 dark:text-gray-400">Create and manage your database schema boards</p>
          </div>
          <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                New Board
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create New Board</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium">Board Name</label>
                  <Input
                    value={newBoardName}
                    onChange={(e) => setNewBoardName(e.target.value)}
                    placeholder="Enter board name"
                  />
                </div>
                <div>
                  <label className="text-sm font-medium">Description (Optional)</label>
                  <Textarea
                    value={newBoardDescription}
                    onChange={(e) => setNewBoardDescription(e.target.value)}
                    placeholder="Enter board description"
                  />
                </div>
                <div className="flex justify-end space-x-2">
                  <Button
                    variant="outline"
                    onClick={() => setShowCreateDialog(false)}
                    className="bg-white text-gray-700"
                  >
                    Cancel
                  </Button>
                  <Button onClick={createBoard}>Create Board</Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        </div>

        {boards.length === 0 ? (
          <div className="text-center py-12">
            <div className="text-gray-400 dark:text-gray-500 mb-4">
              <Database className="h-16 w-16 mx-auto" />
            </div>
            <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">No boards yet</h3>
            <p className="text-gray-600 dark:text-gray-400 mb-4">Create your first schema board to get started</p>
            <Button onClick={() => setShowCreateDialog(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Create Your First Board
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {boards.map((board) => (
              <BoardCard
                key={board.id}
                board={board}
                onEdit={editBoard}
                onDelete={deleteBoard}
                onUpdateName={updateBoardName}
              />
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
