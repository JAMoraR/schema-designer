"use client"

import type React from "react"
import { useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Edit2, Trash2, Calendar, Database, GitBranch } from "lucide-react"
import type { Board } from "@/lib/supabase"

interface BoardCardProps {
  board: Board & {
    table_count?: number
    relationship_count?: number
  }
  onEdit: (id: string) => void
  onDelete: (id: string) => void
  onUpdateName: (id: string, name: string) => void
}

export function BoardCard({ board, onEdit, onDelete, onUpdateName }: BoardCardProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editName, setEditName] = useState(board.name)

  const handleSaveName = () => {
    if (editName.trim() && editName !== board.name) {
      onUpdateName(board.id, editName.trim())
    }
    setIsEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleSaveName()
    } else if (e.key === "Escape") {
      setEditName(board.name)
      setIsEditing(false)
    }
  }

  return (
    <Card className="hover:shadow-lg transition-shadow dark:bg-gray-800 dark:border-gray-700">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          {isEditing ? (
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onBlur={handleSaveName}
              onKeyDown={handleKeyDown}
              className="text-lg font-semibold"
              autoFocus
            />
          ) : (
            <CardTitle className="text-lg cursor-pointer hover:text-indigo-600 dark:hover:text-indigo-400 dark:text-white">
              {board.name}
            </CardTitle>
          )}
          <div className="flex space-x-1">
            <Button variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
              <Edit2 className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onDelete(board.id)}
              className="text-red-500 hover:text-red-700"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
        {board.description && <CardDescription className="dark:text-gray-400">{board.description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          <div className="flex items-center text-sm text-gray-500 dark:text-gray-400">
            <Calendar className="h-4 w-4 mr-2" />
            Last modified: {new Date(board.updated_at).toLocaleDateString()}
          </div>
          <div className="flex items-center justify-between text-sm text-gray-600 dark:text-gray-300">
            <div className="flex items-center">
              <Database className="h-4 w-4 mr-1" />
              {board.table_count || 0} tables
            </div>
            <div className="flex items-center">
              <GitBranch className="h-4 w-4 mr-1" />
              {board.relationship_count || 0} relationships
            </div>
          </div>
          <Button onClick={() => onEdit(board.id)} className="w-full">
            Open Board
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
