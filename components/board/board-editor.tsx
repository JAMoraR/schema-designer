"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { ArrowLeft, Plus, Undo, Redo, FolderSyncIcon as Sync, Trash2, Code, ZoomIn, ZoomOut, Database, FileInput } from "lucide-react"
import { useRouter } from "next/navigation"
import { supabase, type Board, type SchemaTable, type TableAttribute } from "@/lib/supabase"
import { getCurrentUser } from "@/lib/auth"
import { TableCard } from "./table-card"
import { SqlEditor } from "./sql-editor"
import { EREditor } from "./er-editor"
import { ERDiagramVisual } from "./er-diagram-visual"
import { ConnectionLines } from "./connection-lines"
import { QueryEditor } from "./query-editor"
import { SampleDataEditor } from "./sample-data-editor"
import { ThemeToggle } from "@/components/theme-toggle"

interface BoardEditorProps {
  boardId: string
}

type TabType = "board" | "sql" | "er" | "visual-er" | "consultas" | "datos"

interface ParsedTable {
  name: string
  columns: Array<{
    name: string
    type: string
    isPrimaryKey: boolean
    isForeignKey: boolean
    foreignKeyTarget?: {
      table: string
      column: string
    }
  }>
}

interface Position {
  x: number
  y: number
}

export function BoardEditor({ boardId }: BoardEditorProps) {
  const [board, setBoard] = useState<Board | null>(null)
  const [tables, setTables] = useState<SchemaTable[]>([])
  const [attributes, setAttributes] = useState<TableAttribute[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<TabType>("board")
  const [user, setUser] = useState<any>(null)
  const [sqlContent, setSqlContent] = useState("")
  const [erContent, setErContent] = useState("")
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Position>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState<Position>({ x: 0, y: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const spaceRef = useRef(false)
  const router = useRouter()

  useEffect(() => {
    checkUser()
    loadBoard()
  }, [boardId])

  useEffect(() => {
    if (activeTab === "sql") {
      setSqlContent(generateSQL())
    }

    if (activeTab === "er") {
      setErContent(generateER())
    }
  }, [activeTab, tables, attributes])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
      if (activeTab !== "board") return

      e.preventDefault()
      e.stopPropagation()

      if (e.ctrlKey || e.metaKey) {
        const delta = e.deltaY > 0 ? 0.9 : 1.1
        setZoom((prev) => Math.max(0.5, Math.min(3, prev * delta)))
      } else {
        setPan((prev) => ({
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }))
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space" && activeTab === "board") {
        e.preventDefault()
        spaceRef.current = true
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spaceRef.current = false
      }
    }

    container.addEventListener("wheel", handleWheel, { passive: false, capture: true })
    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("keyup", handleKeyUp)
    return () => {
      container.removeEventListener("wheel", handleWheel, true)
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("keyup", handleKeyUp)
    }
  }, [activeTab])

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.button === 0 && (e.ctrlKey || spaceRef.current)) || e.button === 1) {
      e.preventDefault()
      setIsDragging(true)
      setDragStart({ x: e.clientX, y: e.clientY })
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return

    const dx = e.clientX - dragStart.x
    const dy = e.clientY - dragStart.y

    setPan((prev) => ({
      x: prev.x + dx,
      y: prev.y + dy,
    }))
    setDragStart({ x: e.clientX, y: e.clientY })
  }

  const handleMouseUp = () => {
    setIsDragging(false)
  }

  const handleCanvasMouseDown = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button === 0) {
        containerRef.current?.focus()
      }
    },
    [],
  )

  const getCanvasStyle = () => ({
    width: "100%",
    height: "100%",
    position: "relative" as const,
    zIndex: 2,
    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
    transformOrigin: "0 0",
    transition: isDragging ? "none" : undefined,
  })

  const checkUser = async () => {
    const currentUser = await getCurrentUser()
    if (!currentUser) {
      router.push("/")
    } else {
      setUser(currentUser)
    }
  }

  const loadBoard = async () => {
    try {
      // Load board details
      const { data: boardData, error: boardError } = await supabase
        .from("boards")
        .select("*")
        .eq("id", boardId)
        .single()

      if (boardError) throw boardError
      setBoard(boardData)

      // Load tables
      const { data: tablesData, error: tablesError } = await supabase
        .from("schema_tables")
        .select("*")
        .eq("board_id", boardId)
        .order("created_at")

      if (tablesError) throw tablesError
      setTables(tablesData || [])

      // Load attributes
      const { data: attributesData, error: attributesError } = await supabase
        .from("table_attributes")
        .select("*")
        .in("table_id", tablesData?.map((t) => t.id) || [])
        .order("position")

      if (attributesError) throw attributesError
      setAttributes(attributesData || [])
    } catch (error) {
      console.error("Error loading board:", error)
    } finally {
      setLoading(false)
    }
  }

  const parseSQL = (sql: string): ParsedTable[] => {
    const tables: ParsedTable[] = []

    // Limpiar el SQL
    const cleanSQL = sql
      .replace(/--.*$/gm, "") // Remover comentarios de línea
      .replace(/\/\*[\s\S]*?\*\//g, "") // Remover comentarios de bloque
      .replace(/\n/g, " ") // Convertir saltos de línea a espacios
      .replace(/\s+/g, " ") // Normalizar espacios múltiples
      .trim()

    console.log("Clean SQL:", cleanSQL)

    // Dividir por CREATE TABLE statements
    const createTableStatements = cleanSQL.split(/CREATE\s+TABLE/i).filter((stmt) => stmt.trim())

    createTableStatements.forEach((statement) => {
      // Extraer nombre de tabla y contenido - mejorado para capturar todo el contenido
      // Buscar el patrón: nombre_tabla ( ... contenido ... )
      const tableNameMatch = statement.match(/^\s*(\w+)\s*\(/i)
      if (!tableNameMatch) {
        console.log("No table name match for statement:", statement)
        return
      }

      const tableName = tableNameMatch[1]
      
      // Extraer todo entre el primer ( y el último ) antes del ;
      const openParenIndex = statement.indexOf("(")
      const closeParenIndex = statement.lastIndexOf(")")
      
      if (openParenIndex === -1 || closeParenIndex === -1) {
        console.log("No parentheses found for table:", tableName)
        return
      }
      
      const tableContent = statement.substring(openParenIndex + 1, closeParenIndex).trim()

      console.log(`Parsing table: ${tableName}`)
      console.log(`Table content: ${tableContent}`)

      const parsedTable: ParsedTable = {
        name: tableName,
        columns: [],
      }

      // Dividir por comas, respetando paréntesis
      const parts = []
      let current = ""
      let parenCount = 0

      for (let i = 0; i < tableContent.length; i++) {
        const char = tableContent[i]
        if (char === "(") parenCount++
        if (char === ")") parenCount--

        if (char === "," && parenCount === 0) {
          parts.push(current.trim())
          current = ""
        } else {
          current += char
        }
      }
      if (current.trim()) parts.push(current.trim())

      console.log(`Parts for ${tableName}:`, parts)

      // Procesar constraints
      const primaryKeys: string[] = []
      const foreignKeys: Array<{ column: string; refTable: string; refColumn: string }> = []

      parts.forEach((part, index) => {
        const trimmedPart = part.trim()
        console.log(`Processing part ${index}: ${trimmedPart}`)

        // PRIMARY KEY constraint
        if (/PRIMARY\s+KEY/i.test(trimmedPart)) {
          const pkMatch = trimmedPart.match(/PRIMARY\s+KEY\s*\(\s*([^)]+)\s*\)/i)
          if (pkMatch) {
            const pkColumns = pkMatch[1]
              .split(",")
              .map((col) => col.trim().replace(/["`\s]/g, ""))
              .filter((col) => col.length > 0)
            primaryKeys.push(...pkColumns)
            console.log(`Found PK constraint: ${pkColumns.join(", ")}`)
          }
          return
        }

        // FOREIGN KEY constraint
        if (/FOREIGN\s+KEY/i.test(trimmedPart)) {
          const fkMatch = trimmedPart.match(
            /FOREIGN\s+KEY\s*\(\s*([^)]+)\s*\)\s*REFERENCES\s+(\w+)\s*\(\s*([^)]+)\s*\)/i,
          )
          if (fkMatch) {
            const fkColumn = fkMatch[1].trim().replace(/["`]/g, "")
            const refTable = fkMatch[2].trim()
            const refColumn = fkMatch[3].trim().replace(/["`]/g, "")
            foreignKeys.push({ column: fkColumn, refTable, refColumn })
            console.log(`Found FK constraint: ${fkColumn} -> ${refTable}.${refColumn}`)
          }
          return
        }

        // Column definition - mejorado para capturar tipos con tamaños y espacios (DOUBLE PRECISION)
        const columnMatch = trimmedPart.match(/^(\w+)\s+([\w\s]+(?:\([^)]*\))?)/i)
        if (columnMatch) {
          const columnName = columnMatch[1].trim()
          let dataType = columnMatch[2]
          
          // Limpiar el tipo de datos: remover NOT NULL, DEFAULT, etc.
          dataType = dataType
            .replace(/\s+(NOT\s+NULL|NULL|DEFAULT.*|UNIQUE|CHECK.*|REFERENCES.*|PRIMARY\s+KEY.*)/gi, "")
            .trim()
            .toUpperCase()
            .replace(/\s+/g, " ") // Normalizar espacios múltiples pero mantener espacios únicos

          // Verificar si es PRIMARY KEY inline
          const isInlinePK = /PRIMARY\s+KEY/i.test(trimmedPart)

          // Verificar si es FOREIGN KEY inline (REFERENCES)
          const inlineFKMatch = trimmedPart.match(/REFERENCES\s+(\w+)\s*\(\s*(\w+)\s*\)/i)

          console.log(`Found column: ${columnName} ${dataType}, PK: ${isInlinePK}, FK: ${!!inlineFKMatch}`)

          parsedTable.columns.push({
            name: columnName,
            type: dataType,
            isPrimaryKey: isInlinePK,
            isForeignKey: !!inlineFKMatch,
            foreignKeyTarget: inlineFKMatch
              ? {
                  table: inlineFKMatch[1],
                  column: inlineFKMatch[2],
                }
              : undefined,
          })
        }
      })

      // Aplicar constraints a las columnas
      console.log(`Applying constraints for table ${tableName}:`)
      console.log(`  Primary Keys to apply: [${primaryKeys.join(", ")}]`)
      console.log(`  Available columns: [${parsedTable.columns.map(c => c.name).join(", ")}]`)
      
      primaryKeys.forEach((pkCol) => {
        const column = parsedTable.columns.find((col) => col.name.toLowerCase() === pkCol.toLowerCase())
        if (column) {
          column.isPrimaryKey = true
          console.log(`Marked ${pkCol} as PK`)
        } else {
          console.warn(`PK column not found: ${pkCol}. Available columns:`, parsedTable.columns.map(c => c.name))
        }
      })

      foreignKeys.forEach((fk) => {
        const column = parsedTable.columns.find((col) => col.name.toLowerCase() === fk.column.toLowerCase())
        if (column) {
          column.isForeignKey = true
          column.foreignKeyTarget = { table: fk.refTable, column: fk.refColumn }
          console.log(`Marked ${fk.column} as FK -> ${fk.refTable}.${fk.refColumn}`)
        } else {
          console.warn(`FK column not found: ${fk.column}. Available columns:`, parsedTable.columns.map(c => c.name))
        }
      })

      if (parsedTable.columns.length > 0) {
        tables.push(parsedTable)
        console.log(`✓ Added table ${tableName} with ${parsedTable.columns.length} columns`)
        console.log(`  Columns:`, parsedTable.columns.map(c => ({
          name: c.name,
          type: c.type,
          isPK: c.isPrimaryKey,
          isFK: c.isForeignKey,
          fkTarget: c.foreignKeyTarget
        })))
      } else {
        console.warn(`✗ Table ${tableName} has no columns, skipping`)
      }
    })

    console.log("=".repeat(60))
    console.log("✓ PARSING COMPLETED")
    console.log(`  Total tables parsed: ${tables.length}`)
    tables.forEach(t => {
      const pkCount = t.columns.filter(c => c.isPrimaryKey).length
      const fkCount = t.columns.filter(c => c.isForeignKey).length
      console.log(`  - ${t.name}: ${t.columns.length} columns (${pkCount} PKs, ${fkCount} FKs)`)
    })
    console.log("=".repeat(60))
    
    return tables
  }

  const parseSQLAndSync = async () => {
    try {
      setLoading(true)
      console.log("Starting SQL sync...")
      console.log("SQL Content:", sqlContent)

      // Parse SQL
      const parsedTables = parseSQL(sqlContent)
      console.log("Parsed tables:", parsedTables)

      if (parsedTables.length === 0) {
        console.warn("No tables found in SQL")
        alert("No se encontraron tablas válidas en el SQL")
        setLoading(false)
        return
      }

      // Clear existing data
      console.log("Clearing existing data...")
      const tableIds = tables.map((t) => t.id)
      if (tableIds.length > 0) {
        await supabase.from("table_attributes").delete().in("table_id", tableIds)
        await supabase.from("schema_tables").delete().eq("board_id", boardId)
      }

      // Create tables and attributes
      const createdTables: SchemaTable[] = []
      const createdAttributes: TableAttribute[] = []
      const tablePosition = { x: 100, y: 100 }

      console.log("Creating tables...")
      // First pass: Create all tables
      for (const parsedTable of parsedTables) {
        console.log(`Creating table: ${parsedTable.name}`)
        const { data: newTable, error: tableError } = await supabase
          .from("schema_tables")
          .insert({
            board_id: boardId,
            name: parsedTable.name,
            position_x: tablePosition.x,
            position_y: tablePosition.y,
          })
          .select()
          .single()

        if (tableError) {
          console.error("Error creating table:", tableError)
          throw tableError
        }

        createdTables.push(newTable)
        console.log(`Created table: ${newTable.name} with ID: ${newTable.id}`)

        // Update position for next table
        tablePosition.x += 320
        if (tablePosition.x > 1000) {
          tablePosition.x = 100
          tablePosition.y += 300
        }
      }

      console.log("Creating attributes...")
      // Second pass: Create attributes
      for (let i = 0; i < parsedTables.length; i++) {
        const parsedTable = parsedTables[i]
        const createdTable = createdTables[i]

        console.log(`Creating attributes for table: ${parsedTable.name}`)

        for (let j = 0; j < parsedTable.columns.length; j++) {
          const column = parsedTable.columns[j]

          console.log(`Creating attribute: ${column.name} (${column.type})`)

          const { data: newAttribute, error: attrError } = await supabase
            .from("table_attributes")
            .insert({
              table_id: createdTable.id,
              name: column.name,
              data_type: column.type,
              is_primary_key: column.isPrimaryKey,
              is_foreign_key: column.isForeignKey,
              position: j,
            })
            .select()
            .single()

          if (attrError) {
            console.error("Error creating attribute:", attrError)
            throw attrError
          }

          createdAttributes.push(newAttribute)
          console.log(`Created attribute: ${newAttribute.name}`)
        }
      }

      console.log("Setting up foreign key relationships...")
      // Third pass: Set up foreign key relationships
      for (let i = 0; i < parsedTables.length; i++) {
        const parsedTable = parsedTables[i]
        const createdTable = createdTables[i]

        for (const column of parsedTable.columns) {
          if (column.isForeignKey && column.foreignKeyTarget) {
            console.log(
              `Setting up FK: ${column.name} -> ${column.foreignKeyTarget.table}.${column.foreignKeyTarget.column}`,
            )

            // Find the target table and attribute
            const targetTableIndex = parsedTables.findIndex((t) => t.name === column.foreignKeyTarget!.table)
            if (targetTableIndex >= 0) {
              const targetTable = createdTables[targetTableIndex]
              const targetAttribute = createdAttributes.find(
                (attr) => attr.table_id === targetTable.id && attr.name === column.foreignKeyTarget!.column,
              )

              if (targetAttribute) {
                // Update the FK attribute with the target reference
                const fkAttribute = createdAttributes.find(
                  (attr) => attr.table_id === createdTable.id && attr.name === column.name,
                )

                if (fkAttribute) {
                  console.log(`Linking FK ${fkAttribute.id} to PK ${targetAttribute.id}`)

                  const { error: updateError } = await supabase
                    .from("table_attributes")
                    .update({ foreign_key_target: targetAttribute.id })
                    .eq("id", fkAttribute.id)

                  if (updateError) {
                    console.error("Error updating FK relationship:", updateError)
                    throw updateError
                  }

                  // Update local state
                  fkAttribute.foreign_key_target = targetAttribute.id
                  console.log(`Successfully linked FK relationship`)
                }
              } else {
                console.warn(
                  `Target attribute not found: ${column.foreignKeyTarget.table}.${column.foreignKeyTarget.column}`,
                )
              }
            } else {
              console.warn(`Target table not found: ${column.foreignKeyTarget.table}`)
            }
          }
        }
      }

      // Update local state
      console.log("Updating local state...")
      setTables(createdTables)
      setAttributes(createdAttributes)

      // Force re-render of connections
      setTimeout(() => {
        console.log("Switching to board tab...")
        setActiveTab("board")
      }, 100)

      console.log("SQL sync completed successfully!")
    } catch (error) {
      console.error("Error parsing SQL:", error)
      alert(`Error al procesar SQL: ${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setLoading(false)
    }
  }

  const generateER = (): string => {
    const er = {
      tables: tables.map((table) => ({
        id: table.id,
        name: table.name,
        position_x: table.position_x,
        position_y: table.position_y,
        columns: attributes
          .filter((a) => a.table_id === table.id)
          .sort((a, b) => a.position - b.position)
          .map((a) => ({
            id: a.id,
            name: a.name,
            data_type: a.data_type,
            is_primary_key: a.is_primary_key,
            is_foreign_key: a.is_foreign_key,
            foreign_key_target: a.foreign_key_target,
          })),
      })),
      relationships: attributes
        .filter((a) => a.is_foreign_key && a.foreign_key_target)
        .map((a) => {
          const target = attributes.find((t) => t.id === a.foreign_key_target)
          const sourceTable = tables.find((t) => t.id === a.table_id)
          const targetTable = target ? tables.find((t) => t.id === target.table_id) : undefined
          return {
            source: sourceTable ? `${sourceTable.name}.${a.name}` : a.name,
            target: targetTable && target ? `${targetTable.name}.${target.name}` : a.foreign_key_target,
          }
        }),
    }

    return JSON.stringify(er, null, 2)
  }

  const parseERAndSync = async () => {
    try {
      setLoading(true)
      const parsed = JSON.parse(erContent)

      if (!parsed || !Array.isArray(parsed.tables)) {
        alert("Formato E-R inválido: se espera un objeto con 'tables'")
        setLoading(false)
        return
      }

      // Clear existing data
      const tableIds = tables.map((t) => t.id)
      if (tableIds.length > 0) {
        await supabase.from("table_attributes").delete().in("table_id", tableIds)
        await supabase.from("schema_tables").delete().eq("board_id", boardId)
      }

      const createdTables: SchemaTable[] = []
      const createdAttributes: TableAttribute[] = []

      // Create tables
      for (const t of parsed.tables) {
        const { data: newTable, error: tableError } = await supabase
          .from("schema_tables")
          .insert({
            board_id: boardId,
            name: t.name,
            position_x: t.position_x ?? 100,
            position_y: t.position_y ?? 100,
          })
          .select()
          .single()

        if (tableError) throw tableError
        createdTables.push(newTable)
      }

      // Create attributes
      for (const t of parsed.tables) {
        const createdTable = createdTables.shift()!
        for (let i = 0; i < (t.columns || []).length; i++) {
          const col = t.columns[i]
          const { data: newAttr, error: attrError } = await supabase
            .from("table_attributes")
            .insert({
              table_id: createdTable.id,
              name: col.name,
              data_type: col.data_type || col.data_type === 0 ? String(col.data_type) : "VARCHAR(255)",
              is_primary_key: !!col.is_primary_key,
              is_foreign_key: !!col.is_foreign_key,
              position: i,
            })
            .select()
            .single()

          if (attrError) throw attrError
          createdAttributes.push(newAttr)
        }
      }

      // Link foreign keys if possible
      for (const a of createdAttributes) {
        if (a.is_foreign_key && a.foreign_key_target) continue // already linked
        // try to match using names from parsed content (best-effort)
      }

      setTables(createdTables)
      setAttributes(createdAttributes)
      setActiveTab("board")
    } catch (error: any) {
      console.error("Error parsing ER:", error)
      alert(`Error al procesar E-R: ${error?.message ?? error}`)
    } finally {
      setLoading(false)
    }
  }

  const addTable = async () => {
    if (!user) return

    try {
      const newTable = {
        board_id: boardId,
        name: "New Table",
        position_x: Math.floor(Math.random() * 400) + 100,
        position_y: Math.floor(Math.random() * 300) + 100,
      }

      const { data, error } = await supabase.from("schema_tables").insert(newTable).select().single()

      if (error) throw error

      setTables([...tables, data])

      // Add a default id attribute
      const defaultAttribute = {
        table_id: data.id,
        name: "id",
        data_type: "INTEGER",
        is_primary_key: true,
        is_foreign_key: false,
        position: 0,
      }

      const { data: attrData, error: attrError } = await supabase
        .from("table_attributes")
        .insert(defaultAttribute)
        .select()
        .single()

      if (attrError) throw attrError
      setAttributes([...attributes, attrData])
    } catch (error) {
      console.error("Error adding table:", error)
    }
  }

  const updateTablePosition = async (tableId: string, x: number, y: number) => {
    try {
      const { error } = await supabase.from("schema_tables").update({ position_x: x, position_y: y }).eq("id", tableId)

      if (error) throw error

      setTables(tables.map((table) => (table.id === tableId ? { ...table, position_x: x, position_y: y } : table)))
    } catch (error) {
      console.error("Error updating table position:", error)
    }
  }

  const updateTableName = async (tableId: string, name: string) => {
    try {
      const { error } = await supabase.from("schema_tables").update({ name }).eq("id", tableId)

      if (error) throw error

      setTables(tables.map((table) => (table.id === tableId ? { ...table, name } : table)))
    } catch (error) {
      console.error("Error updating table name:", error)
    }
  }

  const deleteTable = async (tableId: string) => {
    if (!confirm("Are you sure you want to delete this table?")) return

    try {
      const { error } = await supabase.from("schema_tables").delete().eq("id", tableId)

      if (error) throw error

      setTables(tables.filter((table) => table.id !== tableId))
      setAttributes(attributes.filter((attr) => attr.table_id !== tableId))
    } catch (error) {
      console.error("Error deleting table:", error)
    }
  }

  const addAttribute = async (tableId: string) => {
    try {
      const tableAttributes = attributes.filter((attr) => attr.table_id === tableId)
      const newAttribute = {
        table_id: tableId,
        name: "new_column",
        data_type: "VARCHAR(255)",
        is_primary_key: false,
        is_foreign_key: false,
        position: tableAttributes.length,
      }

      const { data, error } = await supabase.from("table_attributes").insert(newAttribute).select().single()

      if (error) throw error

      setAttributes([...attributes, data])
    } catch (error) {
      console.error("Error adding attribute:", error)
    }
  }

  const updateAttribute = async (attributeId: string, updates: Partial<TableAttribute>) => {
    try {
      const { error } = await supabase.from("table_attributes").update(updates).eq("id", attributeId)

      if (error) throw error

      setAttributes(attributes.map((attr) => (attr.id === attributeId ? { ...attr, ...updates } : attr)))
    } catch (error) {
      console.error("Error updating attribute:", error)
    }
  }

  const deleteAttribute = async (attributeId: string) => {
    try {
      const { error } = await supabase.from("table_attributes").delete().eq("id", attributeId)

      if (error) throw error

      setAttributes(attributes.filter((attr) => attr.id !== attributeId))
    } catch (error) {
      console.error("Error deleting attribute:", error)
    }
  }

  const generateSQL = () => {
    let sql = ""

    // Helper function to normalize data type with proper size/precision (PostgreSQL compatible)
    const normalizeDataType = (dataType: string, isPrimaryKey: boolean, columnName: string): string => {
      const upperType = dataType.toUpperCase().trim()
      
      // If it already has parentheses with size, return as is
      if (/\(\d+(?:,\s*\d+)?\)/.test(upperType)) {
        return dataType
      }
      
      // For INT primary keys named 'id', use SERIAL (PostgreSQL auto-increment)
      if (isPrimaryKey && columnName.toLowerCase() === "id" && (upperType === "INT" || upperType === "INTEGER")) {
        return "SERIAL"
      }
      
      // Add default sizes for common types (PostgreSQL compatible)
      switch (upperType) {
        case "VARCHAR":
        case "CHAR":
          return `${upperType}(255)`
        case "INT":
        case "INTEGER":
          return "INTEGER"
        case "BIGINT":
          return "BIGINT"
        case "SMALLINT":
          return "SMALLINT"
        case "TINYINT":
          return "SMALLINT" // PostgreSQL doesn't have TINYINT, use SMALLINT
        case "DECIMAL":
        case "NUMERIC":
          return `${upperType}(10, 2)`
        case "FLOAT":
          return "REAL" // PostgreSQL uses REAL for single precision
        case "DOUBLE":
          return "DOUBLE PRECISION" // PostgreSQL syntax
        case "TEXT":
          return "TEXT"
        case "DATE":
          return "DATE"
        case "DATETIME":
          return "TIMESTAMP" // PostgreSQL uses TIMESTAMP instead of DATETIME
        case "TIMESTAMP":
          return "TIMESTAMP"
        case "TIME":
          return "TIME"
        case "BOOLEAN":
        case "BOOL":
          return "BOOLEAN"
        case "BLOB":
          return "BYTEA" // PostgreSQL uses BYTEA for binary data
        case "JSON":
          return "JSONB" // PostgreSQL prefers JSONB over JSON
        case "SERIAL":
          return "SERIAL"
        default:
          // If unknown type, return as is
          return dataType
      }
    }

    tables.forEach((table) => {
      const tableAttrs = attributes.filter((attr) => attr.table_id === table.id)

      sql += `CREATE TABLE ${table.name} (\n`

      const columns = []
      const primaryKeys: string[] = []
      const foreignKeys: string[] = []

      tableAttrs.forEach((attr) => {
        const normalizedType = normalizeDataType(attr.data_type, attr.is_primary_key, attr.name)
        let columnDef = `  ${attr.name} ${normalizedType}`
        
        // Add NOT NULL for primary keys (except SERIAL which is already NOT NULL)
        if (attr.is_primary_key && normalizedType !== "SERIAL") {
          columnDef += " NOT NULL"
          primaryKeys.push(attr.name)
        } else if (attr.is_primary_key) {
          primaryKeys.push(attr.name)
        }

        columns.push(columnDef)

        if (attr.is_foreign_key && attr.foreign_key_target) {
          const targetAttr = attributes.find((a) => a.id === attr.foreign_key_target)
          if (targetAttr) {
            const targetTable = tables.find((t) => t.id === targetAttr.table_id)
            if (targetTable) {
              foreignKeys.push(`  FOREIGN KEY (${attr.name}) REFERENCES ${targetTable.name}(${targetAttr.name})`)
            }
          }
        }
      })

      if (primaryKeys.length > 0) {
        columns.push(`  PRIMARY KEY (${primaryKeys.join(", ")})`)
      }

      foreignKeys.forEach((fk) => columns.push(fk))

      sql += columns.join(",\n") + "\n);\n\n"
    })

    return sql
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-indigo-600"></div>
      </div>
    )
  }

  if (!board) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-semibold text-gray-900 mb-2">Board not found</h2>
          <Button onClick={() => router.push("/dashboard")}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Dashboard
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="h-screen flex flex-col bg-gray-50 dark:bg-gray-900">
      <header className="shrink-0 bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700">
        <div className="max-w-full mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <Button
                variant="ghost"
                onClick={() => router.push("/dashboard")}
                className="mr-4 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back
              </Button>
              <h1 className="text-xl font-bold text-indigo-600 dark:text-indigo-400">{board.name}</h1>
              <nav className="ml-6 flex space-x-8">
                <button
                  onClick={() => setActiveTab("board")}
                  className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium ${
                    activeTab === "board"
                      ? "border-indigo-500 text-gray-900 dark:text-white"
                      : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Board
                </button>
                <button
                  onClick={() => setActiveTab("sql")}
                  className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium ${
                    activeTab === "sql"
                      ? "border-indigo-500 text-gray-900 dark:text-white"
                      : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  <Code className="mr-2 h-4 w-4" />
                  SQL
                </button>
                <button
                  onClick={() => setActiveTab("visual-er")}
                  className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium ${
                    activeTab === "visual-er"
                      ? "border-indigo-500 text-gray-900 dark:text-white"
                      : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  Diagrama E-R
                </button>
                <button
                  onClick={() => setActiveTab("er")}
                  className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium ${
                    activeTab === "er"
                      ? "border-indigo-500 text-gray-900 dark:text-white"
                      : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  JSON
                </button>
                <button
                  onClick={() => setActiveTab("consultas")}
                  className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium ${
                    activeTab === "consultas"
                      ? "border-indigo-500 text-gray-900 dark:text-white"
                      : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  <Database className="mr-2 h-4 w-4" />
                  Consultas
                </button>
                <button
                  onClick={() => setActiveTab("datos")}
                  className={`inline-flex items-center px-1 pt-1 border-b-2 text-sm font-medium ${
                    activeTab === "datos"
                      ? "border-indigo-500 text-gray-900 dark:text-white"
                      : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 hover:border-gray-300 dark:hover:border-gray-600"
                  }`}
                >
                  <FileInput className="mr-2 h-4 w-4" />
                  Datos
                </button>
              </nav>
            </div>
            <div className="flex items-center space-x-4">
              <ThemeToggle />
              <Button
                variant="outline"
                size="sm"
                disabled
                className="dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600"
              >
                <Undo className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled
                className="dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600"
              >
                <Redo className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSqlContent(generateSQL())
                  setActiveTab("sql")
                }}
                className="dark:bg-gray-800 dark:text-gray-200 dark:border-gray-600"
              >
                <Sync className="h-4 w-4 mr-2" />
                Generate SQL
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 dark:bg-gray-800 dark:border-gray-600"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Reset
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 min-h-0">
        {activeTab === "board" ? (
          <div className="flex flex-col h-full">
            <div className="p-4 bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700 flex items-center space-x-2 flex-wrap gap-2">
              <Button onClick={addTable} variant="outline" size="sm" className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600">
                <Plus className="h-4 w-4 mr-2" />
                Add Table
              </Button>
              <div className="border-l border-gray-300 dark:border-gray-600 h-6 mx-2" />
              <Button
                onClick={() => setZoom((prev) => Math.max(0.5, prev - 0.1))}
                variant="outline"
                size="sm"
                className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
              >
                <ZoomOut className="h-4 w-4" />
              </Button>
              <span className="text-sm text-gray-600 dark:text-gray-400 w-12 text-center">{Math.round(zoom * 100)}%</span>
              <Button
                onClick={() => setZoom((prev) => Math.min(3, prev + 0.1))}
                variant="outline"
                size="sm"
                className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
              >
                <ZoomIn className="h-4 w-4" />
              </Button>
              <div className="border-l border-gray-300 dark:border-gray-600 h-6 mx-2" />
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Drag tables to move them. Scroll wheel to zoom, Ctrl+Click or middle button to pan.
              </span>
            </div>
            <div
              ref={containerRef}
              className="flex-1 bg-gray-50 dark:bg-gray-900 overflow-hidden relative"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onContextMenu={(e) => e.preventDefault()}
              tabIndex={0}
              style={{
                cursor: isDragging ? "grabbing" : "grab",
              }}
            >
              <div
                className="absolute inset-0"
                aria-hidden="true"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, rgba(148, 163, 184, 0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148, 163, 184, 0.12) 1px, transparent 1px)",
                  backgroundSize: "20px 20px",
                  backgroundPosition: "0 0",
                  opacity: 0.9,
                }}
              />
              <ConnectionLines tables={tables} attributes={attributes} containerRef={containerRef} zoom={zoom} pan={pan} />
              <div
                ref={canvasRef}
                className="relative"
                style={getCanvasStyle()}
                onMouseDown={handleCanvasMouseDown}
              >
                {tables.map((table) => (
                  <TableCard
                    key={table.id}
                    table={table}
                    attributes={attributes.filter((attr) => attr.table_id === table.id)}
                    allTables={tables}
                    allAttributes={attributes}
                    onUpdatePosition={updateTablePosition}
                    onUpdateName={updateTableName}
                    onDelete={deleteTable}
                    onAddAttribute={addAttribute}
                    onUpdateAttribute={updateAttribute}
                    onDeleteAttribute={deleteAttribute}
                    zoom={zoom}
                    pan={pan}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === "sql" ? (
          <SqlEditor sql={sqlContent} onSqlChange={setSqlContent} onSync={parseSQLAndSync} />
        ) : activeTab === "visual-er" ? (
          <ERDiagramVisual 
            tables={tables} 
            attributes={attributes}
            onExport={generateER}
          />
        ) : activeTab === "consultas" ? (
          <QueryEditor />
        ) : activeTab === "datos" ? (
          <SampleDataEditor tables={tables} attributes={attributes} />
        ) : (
          <EREditor er={erContent} onErChange={setErContent} onSync={parseERAndSync} />
        )}
      </main>
    </div>
  )
}
