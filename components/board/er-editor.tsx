"use client"

import { useState, useEffect } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Copy, Download, Upload } from "lucide-react"

interface EREditorProps {
  er: string
  onErChange?: (er: string) => void
  onSync?: () => void
}

export function EREditor({ er, onErChange, onSync }: EREditorProps) {
  const [erContent, setErContent] = useState(er)

  useEffect(() => {
    setErContent(er)
  }, [er])

  const handleErChange = (value: string) => {
    setErContent(value)
    onErChange?.(value)
  }

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(erContent)
    } catch (err) {
      console.error("Failed to copy E-R to clipboard:", err)
    }
  }

  const downloadEr = () => {
    const blob = new Blob([erContent], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "er.json"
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
            Copy E-R
          </Button>
          <Button
            onClick={downloadEr}
            variant="outline"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <Download className="h-4 w-4 mr-2" />
            Download
          </Button>
          {onSync && (
            <Button onClick={onSync} variant="default" className="bg-indigo-600 hover:bg-indigo-700 text-white">
              <Upload className="h-4 w-4 mr-2" />
              Import E-R to Board
            </Button>
          )}
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Edita el E-R en formato JSON y haz Import para sincronizar con el board
          </span>
        </div>
      </div>
      <div className="p-4 bg-gray-50 dark:bg-gray-900">
        <Textarea
          value={erContent}
          onChange={(e) => handleErChange(e.target.value)}
          className="font-mono text-sm min-h-[600px] resize-none dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600"
          placeholder="El E-R (JSON) aparecerá aquí..."
        />
      </div>
    </div>
  )
}
