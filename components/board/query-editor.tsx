"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Play, Copy, Loader2, AlertCircle, RotateCcw } from "lucide-react"
import { executeSQL } from "@/lib/exec-sql"

interface QueryResult {
  columns: string[]
  rows: Record<string, unknown>[]
}

export function QueryEditor() {
  const [sql, setSql] = useState("-- Escribe tu consulta SQL aquí\nSELECT * FROM boards LIMIT 10;")
  const [result, setResult] = useState<QueryResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rowCount, setRowCount] = useState<number | null>(null)

  const executeQuery = async () => {
    if (!sql.trim()) return

    setLoading(true)
    setError(null)
    setResult(null)
    setRowCount(null)

    const { data, error: execError } = await executeSQL(sql.trim())

    if (execError) {
      setError(execError)
      setLoading(false)
      return
    }

    if (data && Array.isArray(data) && data.length > 0) {
      const columns = Object.keys(data[0])
      setResult({ columns, rows: data })
      setRowCount(data.length)
    } else {
      const isModifying = /^\s*(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|TRUNCATE)\b/i.test(sql.trim())
      if (isModifying) {
        setRowCount((data as any)?.length ?? 0)
      } else {
        setResult({ columns: [], rows: [] })
        setRowCount(0)
      }
    }

    setLoading(false)
  }

  const copyResults = async () => {
    if (!result) return
    const text = [
      result.columns.join("\t"),
      ...result.rows.map((r) => result.columns.map((c) => String(r[c] ?? "NULL")).join("\t")),
    ].join("\n")
    await navigator.clipboard.writeText(text)
  }

  const clearAll = () => {
    setResult(null)
    setError(null)
    setRowCount(null)
    setSql("-- Escribe tu consulta SQL aquí\nSELECT * FROM boards LIMIT 10;")
  }

  return (
    <div className="h-full flex flex-col">
      <div className="p-4 bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700">
        <div className="flex items-center space-x-4">
          <Button
            onClick={executeQuery}
            disabled={loading || !sql.trim()}
            variant="default"
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Play className="h-4 w-4 mr-2" />
            )}
            Ejecutar
          </Button>
          <Button
            onClick={copyResults}
            disabled={!result}
            variant="outline"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <Copy className="h-4 w-4 mr-2" />
            Copiar Resultados
          </Button>
          <Button
            onClick={clearAll}
            variant="outline"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <RotateCcw className="h-4 w-4 mr-2" />
            Limpiar
          </Button>
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Escribe SQL y haz clic en Ejecutar
          </span>
        </div>
      </div>
      <div className="flex-1 flex flex-col min-h-0">
        <div className="p-4 bg-gray-50 dark:bg-gray-900 border-b dark:border-gray-700">
          <Textarea
            value={sql}
            onChange={(e) => setSql(e.target.value)}
            className="font-mono text-sm min-h-[120px] resize-y dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600"
            placeholder="Escribe tu consulta SQL aquí..."
          />
        </div>
        <div className="flex-1 overflow-auto p-4 bg-gray-50 dark:bg-gray-900">
          {loading && (
            <div className="flex items-center justify-center h-32">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            </div>
          )}

          {error && (
            <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
              <div className="flex items-start">
                <AlertCircle className="h-5 w-5 text-red-500 mr-2 mt-0.5 shrink-0" />
                <pre className="text-sm text-red-700 dark:text-red-300 whitespace-pre-wrap font-mono">{error}</pre>
              </div>
            </div>
          )}

          {result && !loading && (
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-2">
                {rowCount !== null && `${rowCount} fila(s) obtenidas`}
                {result.columns.length > 0 && ` · ${result.columns.length} columna(s)`}
              </p>
              {result.columns.length > 0 ? (
                <div className="overflow-auto border rounded-lg dark:border-gray-700">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        {result.columns.map((col) => (
                          <TableHead key={col} className="font-mono text-xs dark:text-gray-300">
                            {col}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {result.rows.map((row, i) => (
                        <TableRow key={i}>
                          {result.columns.map((col) => (
                            <TableCell
                              key={col}
                              className="font-mono text-xs dark:text-gray-300 max-w-[300px] truncate"
                            >
                              {row[col] === null ? (
                                <span className="text-gray-400 italic">NULL</span>
                              ) : (
                                String(row[col])
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Consulta ejecutada correctamente. No se devolvieron filas.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
