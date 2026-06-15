"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Copy, Download, Upload } from "lucide-react"

interface SqlEditorProps {
  sql: string
  onSqlChange?: (sql: string) => void
  onSync?: () => void
}

export function SqlEditor({ sql, onSqlChange, onSync }: SqlEditorProps) {
  const [sqlContent, setSqlContent] = useState(sql)

  const handleSqlChange = (value: string) => {
    setSqlContent(value)
    onSqlChange?.(value)
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(sqlContent)
      // You could add a toast notification here
    } catch (err) {
      console.error("Failed to copy SQL to clipboard:", err)
    }
  }

  const downloadSql = () => {
    const blob = new Blob([sqlContent], { type: "text/sql" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "schema.sql"
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  return (
    <div className="h-full">
      <div className="p-4 bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700">
        <div className="flex items-center space-x-4">
          <Button
            onClick={copyToClipboard}
            variant="outline"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <Copy className="h-4 w-4 mr-2" />
            Copy SQL
          </Button>
          <Button
            onClick={downloadSql}
            variant="outline"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <Download className="h-4 w-4 mr-2" />
            Download
          </Button>
          {onSync && (
            <Button
              onClick={onSync}
              variant="default"
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              <Upload className="h-4 w-4 mr-2" />
              Import SQL to Board
            </Button>
          )}
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Edit SQL directly and click Import to update the visual board
          </span>
        </div>
      </div>
      <div className="p-4 bg-gray-50 dark:bg-gray-900">
        <Textarea
          value={sqlContent}
          onChange={(e) => handleSqlChange(e.target.value)}
          className="font-mono text-sm min-h-[600px] resize-none dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600"
          placeholder="Your SQL will appear here..."
        />
      </div>
    </div>
  )
}
