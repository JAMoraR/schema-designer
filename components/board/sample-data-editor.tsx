"use client"

import { useState, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Plus, Trash2, Copy, Play, Loader2, AlertCircle, CheckCircle2 } from "lucide-react"
import { type SchemaTable, type TableAttribute } from "@/lib/supabase"
import { executeSQL } from "@/lib/exec-sql"

interface SampleDataEditorProps {
  tables: SchemaTable[]
  attributes: TableAttribute[]
}

interface RowData {
  id: string
  values: Record<string, string>
}

export function SampleDataEditor({ tables, attributes }: SampleDataEditorProps) {
  const [rowsByTable, setRowsByTable] = useState<Record<string, RowData[]>>({})
  const [generatedSql, setGeneratedSql] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const tableColumns = useMemo(() => {
    const map: Record<string, TableAttribute[]> = {}
    for (const table of tables) {
      map[table.id] = attributes
        .filter((a) => a.table_id === table.id)
        .sort((a, b) => a.position - b.position)
    }
    return map
  }, [tables, attributes])

  const totalRows = useMemo(
    () => Object.values(rowsByTable).reduce((sum, rows) => sum + rows.length, 0),
    [rowsByTable],
  )

  const addRow = (tableId: string) => {
    setRowsByTable((prev) => ({
      ...prev,
      [tableId]: [...(prev[tableId] || []), { id: crypto.randomUUID(), values: {} }],
    }))
  }

  const removeRow = (tableId: string, rowId: string) => {
    setRowsByTable((prev) => ({
      ...prev,
      [tableId]: (prev[tableId] || []).filter((r) => r.id !== rowId),
    }))
  }

  const updateValue = (tableId: string, rowId: string, columnName: string, value: string) => {
    setRowsByTable((prev) => ({
      ...prev,
      [tableId]: (prev[tableId] || []).map((r) =>
        r.id === rowId ? { ...r, values: { ...r.values, [columnName]: value } } : r,
      ),
    }))
  }

  const generateInsertSQL = () => {
    let sql = ""

    for (const table of tables) {
      const rows = rowsByTable[table.id] || []
      if (rows.length === 0) continue

      const cols = tableColumns[table.id] || []
      const colNames = cols.map((c) => c.name)

      const valuesStr = rows
        .map((row) => {
          const vals = colNames.map((col) => {
            const val = row.values[col]
            if (!val || val.trim() === "") return "DEFAULT"
            const escaped = val.replace(/'/g, "''")
            if (/^\d+(\.\d+)?$/.test(val)) return val
            return `'${escaped}'`
          })
          return `  (${vals.join(", ")})`
        })
        .join(",\n")

      sql += `INSERT INTO ${table.name} (${colNames.join(", ")}) VALUES\n${valuesStr};\n\n`
    }

    setGeneratedSql(sql)
    return sql
  }

  const copySql = async () => {
    if (!generatedSql) return
    await navigator.clipboard.writeText(generatedSql)
  }

  const executeInsert = async () => {
    if (totalRows === 0) {
      setError("Agrega al menos una fila de datos antes de insertar")
      return
    }

    setLoading(true)
    setError(null)
    setSuccess(null)

    const sql = generateInsertSQL()

    if (!sql.trim()) {
      setError("No se pudo generar SQL para los datos ingresados")
      setLoading(false)
      return
    }

    const { error: execError } = await executeSQL(sql)

    if (execError) {
      setError(execError)
      setLoading(false)
      return
    }

    setSuccess(`Datos insertados correctamente en la base de datos.`)
    setLoading(false)
  }

  const clearAll = () => {
    setRowsByTable({})
    setGeneratedSql("")
    setError(null)
    setSuccess(null)
  }

  if (tables.length === 0) {
    return (
      <div className="h-full flex items-center justify-center bg-gray-50 dark:bg-gray-900">
        <p className="text-gray-500 dark:text-gray-400">
          No hay tablas en este board. Crea tablas primero para agregar datos de ejemplo.
        </p>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col bg-gray-50 dark:bg-gray-900">
      <div className="p-4 bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700">
        <div className="flex items-center space-x-4 flex-wrap gap-2">
          <Button
            onClick={executeInsert}
            disabled={loading || totalRows === 0}
            variant="default"
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Play className="h-4 w-4 mr-2" />
            )}
            Insertar Datos
          </Button>
          <Button
            onClick={() => {
              generateInsertSQL()
            }}
            variant="outline"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <Copy className="h-4 w-4 mr-2" />
            Generar SQL
          </Button>
          {generatedSql && (
            <Button
              onClick={copySql}
              variant="outline"
              className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
            >
              <Copy className="h-4 w-4 mr-2" />
              Copiar SQL
            </Button>
          )}
          <Button
            onClick={clearAll}
            variant="outline"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <Trash2 className="h-4 w-4 mr-2" />
            Limpiar
          </Button>
          <span className="text-sm text-gray-500 dark:text-gray-400">
            {totalRows > 0 ? `${totalRows} fila(s) agregadas` : "Agrega filas con datos de ejemplo"}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-4 space-y-6">
        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4">
            <div className="flex items-start">
              <AlertCircle className="h-5 w-5 text-red-500 mr-2 mt-0.5 shrink-0" />
              <pre className="text-sm text-red-700 dark:text-red-300 whitespace-pre-wrap font-mono">{error}</pre>
            </div>
          </div>
        )}

        {success && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-lg p-4">
            <div className="flex items-center">
              <CheckCircle2 className="h-5 w-5 text-green-500 mr-2 shrink-0" />
              <p className="text-sm text-green-700 dark:text-green-300">{success}</p>
            </div>
          </div>
        )}

        {tables.map((table) => {
          const cols = tableColumns[table.id] || []
          const rows = rowsByTable[table.id] || []

          return (
            <div
              key={table.id}
              className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border dark:border-gray-700"
            >
              <div className="px-4 py-3 border-b dark:border-gray-700 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">{table.name}</h3>
                <Button onClick={() => addRow(table.id)} variant="outline" size="sm" className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600">
                  <Plus className="h-3 w-3 mr-1" />
                  Agregar Fila
                </Button>
              </div>

              {rows.length === 0 ? (
                <div className="p-4 text-center text-sm text-gray-400 dark:text-gray-500">
                  Sin datos. Haz clic en "Agregar Fila" para añadir datos de ejemplo.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b dark:border-gray-700">
                        {cols.map((col) => (
                          <th
                            key={col.id}
                            className="px-3 py-2 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider"
                          >
                            <span>{col.name}</span>
                            <span className="ml-1 text-gray-400 dark:text-gray-500 font-normal normal-case">
                              ({col.data_type.toLowerCase()})
                            </span>
                          </th>
                        ))}
                        <th className="px-3 py-2 w-16" />
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id} className="border-b dark:border-gray-700 last:border-0">
                          {cols.map((col) => (
                            <td key={col.id} className="px-3 py-2">
                              <input
                                type="text"
                                value={row.values[col.name] || ""}
                                onChange={(e) => updateValue(table.id, row.id, col.name, e.target.value)}
                                placeholder={col.is_primary_key ? `PK: ${col.data_type}` : col.data_type}
                                className="w-full bg-transparent border-b border-gray-200 dark:border-gray-600 focus:border-indigo-500 dark:focus:border-indigo-400 outline-none py-1 text-sm dark:text-gray-200 placeholder:text-gray-400"
                              />
                            </td>
                          ))}
                          <td className="px-3 py-2">
                            <Button
                              onClick={() => removeRow(table.id, row.id)}
                              variant="ghost"
                              size="sm"
                              className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20"
                            >
                              <Trash2 className="h-3 w-3" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )
        })}

        {generatedSql && (
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-sm border dark:border-gray-700">
            <div className="px-4 py-3 border-b dark:border-gray-700">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">SQL Generado</h3>
            </div>
            <div className="p-4">
              <Textarea
                value={generatedSql}
                readOnly
                className="font-mono text-sm min-h-[150px] resize-y dark:bg-gray-900 dark:text-gray-200 dark:border-gray-600"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
