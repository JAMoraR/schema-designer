"use client"

import { useState, useRef, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Copy,
  Download,
  ZoomIn,
  ZoomOut,
  Plus,
  Trash2,
  ArrowRight,
  Square,
  Type,
} from "lucide-react"
import type { SchemaTable, TableAttribute } from "@/lib/supabase"
import { generateMermaidERDiagram, generatePlantUMLERDiagram, generateERDiagramData, getERDiagramStats } from "@/lib/er-utils"

interface ERDiagramEditorProps {
  tables: SchemaTable[]
  attributes: TableAttribute[]
  onTablesChange: (tables: SchemaTable[]) => void
  onAttributesChange: (attributes: TableAttribute[]) => void
  onSyncToBoard: () => void
}

interface Position {
  x: number
  y: number
}

interface Relationship {
  id: string
  fromTableId: string
  toTableId: string
  fromCardinality: "1" | "N"
  toCardinality: "1" | "N"
}

interface EditorEntity extends SchemaTable {
  isSelected?: boolean
}

const ENTITY_WIDTH = 120
const ENTITY_HEIGHT = 68
const ATTRIBUTE_RADIUS = 20
const ATTRIBUTE_SPACING = 48

export function ERDiagramEditor({
  tables,
  attributes,
  onTablesChange,
  onAttributesChange,
  onSyncToBoard,
}: ERDiagramEditorProps) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Position>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState<Position>({ x: 0, y: 0 })
  const [creatingTable, setCreatingTable] = useState(false)
  const [newTableName, setNewTableName] = useState("")
  const [selectedEntities, setSelectedEntities] = useState<string[]>([])
  const [selectedAttributes, setSelectedAttributes] = useState<string[]>([])
  const [selectedRelationshipIds, setSelectedRelationshipIds] = useState<string[]>([])
  const [selectedAttributeLinkIds, setSelectedAttributeLinkIds] = useState<string[]>([])
  const [isConnecting, setIsConnecting] = useState(false)
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null)
  const [connectingFromCardinality, setConnectingFromCardinality] = useState<"1" | "N">("N")
  const [relationships, setRelationships] = useState<Relationship[]>([])
  const [draggedPosition, setDraggedPosition] = useState<Position | null>(null)
  const [draggedTableId, setDraggedTableId] = useState<string | null>(null)
  const [draggedAttributeId, setDraggedAttributeId] = useState<string | null>(null)
  const [draggedAttributeTableId, setDraggedAttributeTableId] = useState<string | null>(null)
  const [attributeOffsets, setAttributeOffsets] = useState<Record<string, Position>>({})
  const [isAttributeConnecting, setIsAttributeConnecting] = useState(false)
  const [connectingAttributeId, setConnectingAttributeId] = useState<string | null>(null)
  const [connectingAttributeTableId, setConnectingAttributeTableId] = useState<string | null>(null)
  const [attributeLinks, setAttributeLinks] = useState<Array<{ id: string; attrId: string; fromTableId: string; toTableId: string; targetAttrId?: string | null; fromCard?: "1" | "N"; toCard?: "1" | "N" }>>([])
  // Marquee selection state
  const [marquee, setMarquee] = useState<{ active: boolean; start: Position | null; end: Position | null }>({ active: false, start: null, end: null })
  // Toolbar / tool state
  const [tool, setTool] = useState<"select" | "addEntity" | "addAttribute" | "connect">("select")
  const [connectTarget, setConnectTarget] = useState<"table" | "attribute">("table")
  const [plannedFromCard, setPlannedFromCard] = useState<"1" | "N">("N")
  const [plannedToCard, setPlannedToCard] = useState<"1" | "N">("1")
  const [pendingAttributeTable, setPendingAttributeTable] = useState<string | null>(null)
  const [mousePosition, setMousePosition] = useState<Position>({ x: 0, y: 0 })

  const containerRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)

  // Reconstruir relaciones basadas en FKs existentes
  useEffect(() => {
    const newRelationships: Relationship[] = []
    const processedRels = new Set<string>()

    attributes.forEach((attr) => {
      if (attr.is_foreign_key && attr.foreign_key_target) {
        const targetAttr = attributes.find((a) => a.id === attr.foreign_key_target)
        if (targetAttr) {
          const relKey = `${attr.table_id}-${targetAttr.table_id}`
          if (!processedRels.has(relKey)) {
            newRelationships.push({
              id: relKey,
              fromTableId: attr.table_id,
              toTableId: targetAttr.table_id,
              fromCardinality: "N",
              toCardinality: "1",
            })
            processedRels.add(relKey)
          }
        }
      }
    })

    setRelationships(newRelationships)
  }, [attributes])
  
  const getAttributePosition = (entityPos: Position, attrIndex: number, totalAttrs: number): Position => {
    if (totalAttrs === 0) {
      return { x: entityPos.x + ENTITY_WIDTH / 2, y: entityPos.y + ENTITY_HEIGHT / 2 }
    }
    const angle = (attrIndex / totalAttrs) * 2 * Math.PI - Math.PI / 2
    const x = entityPos.x + ENTITY_WIDTH / 2 + Math.cos(angle) * ATTRIBUTE_SPACING
    const y = entityPos.y + ENTITY_HEIGHT / 2 + Math.sin(angle) * ATTRIBUTE_SPACING
    return { x, y }
  }

  // Obtener atributos de una tabla
  const getTableAttributes = (tableId: string): TableAttribute[] => {
    return attributes.filter((a) => a.table_id === tableId).sort((a, b) => a.position - b.position)
  }

  // Manejo del zoom con rueda del ratón
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const delta = e.deltaY > 0 ? 0.9 : 1.1
      setZoom((prev) => Math.max(0.5, Math.min(3, prev * delta)))
    }

    container.addEventListener("wheel", handleWheel, { passive: false, capture: true })
    return () => container.removeEventListener("wheel", handleWheel, true as any)
  }, [])

  // Manejo de pan
  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    // Pan with Ctrl+left or middle click
    if ((e.button === 0 && e.ctrlKey) || e.button === 1) {
      e.preventDefault()
      setIsDragging(true)
      setDragStart({ x: e.clientX, y: e.clientY })
      return
    }

    // Start marquee selection with left click (only when in select tool)
    if (e.button === 0 && tool === "select") {
      // Convert client to svg coords
      const rect = svgRef.current?.getBoundingClientRect()
      const x = rect ? (e.clientX - rect.left - pan.x) / zoom : (e.clientX - pan.x) / zoom
      const y = rect ? (e.clientY - rect.top - pan.y) / zoom : (e.clientY - pan.y) / zoom
      setMarquee({ active: true, start: { x, y }, end: { x, y } })
      // clear previous selection
      setSelectedEntities([])
      setSelectedAttributes([])
      setSelectedRelationshipIds([])
      setSelectedAttributeLinkIds([])
    }
  }

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (isDragging) {
      const dx = e.clientX - dragStart.x
      const dy = e.clientY - dragStart.y
      setPan((prev) => ({
        x: prev.x + dx,
        y: prev.y + dy,
      }))
      setDragStart({ x: e.clientX, y: e.clientY })
    }
    
    // Rastrear posición del mouse para la línea de conexión (tablas)
    if (isConnecting || isAttributeConnecting) {
      setMousePosition({
        x: (e.clientX - pan.x) / zoom,
        y: (e.clientY - pan.y) / zoom,
      })
    }

    // Drag attribute
    if (draggedAttributeId && draggedAttributeTableId) {
      const rect = svgRef.current?.getBoundingClientRect()
      const mouseX = rect ? (e.clientX - rect.left - pan.x) / zoom : (e.clientX - pan.x) / zoom
      const mouseY = rect ? (e.clientY - rect.top - pan.y) / zoom : (e.clientY - pan.y) / zoom
      const table = tables.find((t) => t.id === draggedAttributeTableId)
      if (table) {
        const tableCenterX = table.position_x + ENTITY_WIDTH / 2
        const tableCenterY = table.position_y + ENTITY_HEIGHT / 2
        const offset = { x: mouseX - tableCenterX, y: mouseY - tableCenterY }
        setAttributeOffsets((prev) => ({ ...prev, [draggedAttributeId as string]: offset }))
      }
    }

    // Update marquee
    if (marquee.active && marquee.start) {
      const rect = svgRef.current?.getBoundingClientRect()
      const x = rect ? (e.clientX - rect.left - pan.x) / zoom : (e.clientX - pan.x) / zoom
      const y = rect ? (e.clientY - rect.top - pan.y) / zoom : (e.clientY - pan.y) / zoom
      setMarquee((m) => ({ ...m, end: { x, y } }))
    }
  }

  const handleMouseUp = () => {
    // If finishing attribute connection, try to detect table under cursor
    if (isAttributeConnecting) {
      // mousePosition is in svg coords
      const targetTableId = getTableAtPoint(mousePosition.x, mousePosition.y)
      completeAttributeConnection(targetTableId)
      return
    }

    setIsDragging(false)
  }

  const addNewTable = () => {
    if (!newTableName.trim()) return

    const newTable: SchemaTable = {
      id: `temp-${Date.now()}`,
      board_id: "",
      name: newTableName,
      position_x: 100 + Math.random() * 300,
      position_y: 100 + Math.random() * 200,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    onTablesChange([...tables, newTable])
    
    // Crear atributo ID por defecto
    const newAttr: TableAttribute = {
      id: `temp-attr-${Date.now()}`,
      table_id: newTable.id,
      name: "id",
      data_type: "INTEGER",
      is_primary_key: true,
      is_foreign_key: false,
      position: 0,
      foreign_key_target: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }

    onAttributesChange([...attributes, newAttr])
    setNewTableName("")
    setCreatingTable(false)
  }

  const quickAddEntity = () => {
    const name = `entity_${tables.length + 1}`
    setNewTableName(name)
    // create immediately without opening input
    const newTable: SchemaTable = {
      id: `temp-${Date.now()}`,
      board_id: "",
      name,
      position_x: 150 + Math.random() * 300,
      position_y: 150 + Math.random() * 200,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    onTablesChange([...tables, newTable])
    const newAttr: TableAttribute = {
      id: `temp-attr-${Date.now()}`,
      table_id: newTable.id,
      name: "id",
      data_type: "INTEGER",
      is_primary_key: true,
      is_foreign_key: false,
      position: 0,
      foreign_key_target: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }
    onAttributesChange([...attributes, newAttr])
  }

  const deleteEntity = (tableId: string) => {
    onTablesChange(tables.filter((t) => t.id !== tableId))
    onAttributesChange(attributes.filter((a) => a.table_id !== tableId))
    setRelationships(relationships.filter((r) => r.fromTableId !== tableId && r.toTableId !== tableId))
  }

  const startConnection = (tableId: string, cardinality: "1" | "N") => {
    setIsConnecting(true)
    setConnectingFrom(tableId)
    setConnectingFromCardinality(cardinality)
  }

  const completeConnection = (toTableId: string, toCardinality: "1" | "N") => {
    if (!connectingFrom || connectingFrom === toTableId) {
      setIsConnecting(false)
      setConnectingFrom(null)
      return
    }

    const newRel: Relationship = {
      id: `rel-${Date.now()}`,
      fromTableId: connectingFrom,
      toTableId,
      fromCardinality: connectingFromCardinality,
      toCardinality: toCardinality,
    }

    setRelationships([...relationships, newRel])
    setIsConnecting(false)
    setConnectingFrom(null)
  }

  const handleTableDragStart = (tableId: string, e: React.MouseEvent) => {
    if (isConnecting) return
    e.stopPropagation()
    setDraggedTableId(tableId)
    const table = tables.find((t) => t.id === tableId)
    if (table) {
      setDraggedPosition({
        x: e.clientX - table.position_x * zoom - pan.x,
        y: e.clientY - table.position_y * zoom - pan.y,
      })
    }
  }

  const handleAttributeDragStart = (attrId: string, tableId: string, e: React.MouseEvent) => {
    e.stopPropagation()
    // if toolbar is connect and connectTarget is attribute, start attribute connection
    if (tool === "connect" && connectTarget === "attribute") {
      startAttributeConnection(attrId, tableId)
      return
    }
    // if toolbar is addAttribute and pendingAttributeTable set to this table, ignore drag
    if (tool === "addAttribute") {
      // treat as place attribute on this table
      const newAttr: TableAttribute = {
        id: `temp-attr-${Date.now()}`,
        table_id: tableId,
        name: `attr_${attributes.filter(a=>a.table_id===tableId).length+1}`,
        data_type: "TEXT",
        is_primary_key: false,
        is_foreign_key: false,
        position: attributes.filter(a=>a.table_id===tableId).length,
        foreign_key_target: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }
      onAttributesChange([...attributes, newAttr])
      setTool("select")
      return
    }

    setDraggedAttributeId(attrId)
    setDraggedAttributeTableId(tableId)
    // initialize offset if not present
    setAttributeOffsets((prev) => {
      if (prev[attrId]) return prev
      const rect = svgRef.current?.getBoundingClientRect()
      const mouseX = rect ? (e.clientX - rect.left - pan.x) / zoom : (e.clientX - pan.x) / zoom
      const mouseY = rect ? (e.clientY - rect.top - pan.y) / zoom : (e.clientY - pan.y) / zoom
      const table = tables.find((t) => t.id === tableId)
      if (!table) return prev
      const tableCenterX = table.position_x + ENTITY_WIDTH / 2
      const tableCenterY = table.position_y + ENTITY_HEIGHT / 2
      return { ...prev, [attrId]: { x: mouseX - tableCenterX, y: mouseY - tableCenterY } }
    })
  }

  const startAttributeConnection = (attrId: string, tableId: string) => {
    setIsAttributeConnecting(true)
    setConnectingAttributeId(attrId)
    setConnectingAttributeTableId(tableId)
  }

  const getTableAtPoint = (x: number, y: number): string | null => {
    for (const t of tables) {
      if (x >= t.position_x && x <= t.position_x + ENTITY_WIDTH && y >= t.position_y && y <= t.position_y + ENTITY_HEIGHT) {
        return t.id
      }
    }
    return null
  }

  const completeAttributeConnection = (toTableId: string | null) => {
    if (!connectingAttributeId || !connectingAttributeTableId) {
      setIsAttributeConnecting(false)
      setConnectingAttributeId(null)
      setConnectingAttributeTableId(null)
      return
    }

    if (!toTableId) {
      // Cancel
      setIsAttributeConnecting(false)
      setConnectingAttributeId(null)
      setConnectingAttributeTableId(null)
      return
    }

    // Find PK attribute of target table if available
    const targetAttrs = attributes.filter((a) => a.table_id === toTableId)
    const pk = targetAttrs.find((a) => a.is_primary_key)
    const targetAttrId = pk ? pk.id : null

    // Update attributes: mark as FK
    onAttributesChange(
      attributes.map((a) =>
        a.id === connectingAttributeId
          ? { ...a, is_foreign_key: true, foreign_key_target: targetAttrId }
          : a
      )
    )

    // Add visual link
    const newLink = {
      id: `alink-${Date.now()}`,
      attrId: connectingAttributeId,
      fromTableId: connectingAttributeTableId,
      toTableId,
      targetAttrId,
      fromCard: plannedFromCard,
      toCard: plannedToCard,
    }
    setAttributeLinks((prev) => [...prev, newLink])

    setIsAttributeConnecting(false)
    setConnectingAttributeId(null)
    setConnectingAttributeTableId(null)
  }

  const handleTableDrag = (e: React.MouseEvent) => {
    // If dragging attribute, ignore table drag
    if (draggedAttributeId) return

    if (!draggedTableId || !draggedPosition) return

    const newX = (e.clientX - pan.x) / zoom - draggedPosition.x / zoom
    const newY = (e.clientY - pan.y) / zoom - draggedPosition.y / zoom

    onTablesChange(
      tables.map((t) => (t.id === draggedTableId ? { ...t, position_x: newX, position_y: newY } : t))
    )
  }

  const handleTableDragEnd = () => {
    setDraggedTableId(null)
    setDraggedPosition(null)
    setDraggedAttributeId(null)
    setDraggedAttributeTableId(null)
  }

  // On mouse up finalize marquee selection
  useEffect(() => {
    if (!marquee.active) return
    const onUp = () => {
      if (!marquee.start || !marquee.end) {
        setMarquee({ active: false, start: null, end: null })
        return
      }
      const x1 = Math.min(marquee.start.x, marquee.end.x)
      const x2 = Math.max(marquee.start.x, marquee.end.x)
      const y1 = Math.min(marquee.start.y, marquee.end.y)
      const y2 = Math.max(marquee.start.y, marquee.end.y)

      // Select entities entirely inside rect
      const selEntities = tables.filter((t) => {
        return (
          t.position_x >= x1 &&
          t.position_x + ENTITY_WIDTH <= x2 &&
          t.position_y >= y1 &&
          t.position_y + ENTITY_HEIGHT <= y2
        )
      }).map((t) => t.id)

      // Select attributes entirely inside rect
      const selAttrs: string[] = []
      attributes.forEach((a) => {
        const table = tables.find((t) => t.id === a.table_id)
        if (!table) return
        const tableCenter = { x: table.position_x + ENTITY_WIDTH / 2, y: table.position_y + ENTITY_HEIGHT / 2 }
        const off = attributeOffsets[a.id]
        const pos = off ? { x: tableCenter.x + off.x, y: tableCenter.y + off.y } : getAttributePosition({ x: table.position_x, y: table.position_y }, getTableAttributes(a.table_id).findIndex((aa) => aa.id === a.id), getTableAttributes(a.table_id).length)
        const left = pos.x - ATTRIBUTE_RADIUS
        const right = pos.x + ATTRIBUTE_RADIUS
        const top = pos.y - ATTRIBUTE_RADIUS * 0.6
        const bottom = pos.y + ATTRIBUTE_RADIUS * 0.6
        if (left >= x1 && right <= x2 && top >= y1 && bottom <= y2) selAttrs.push(a.id)
      })

      // Select relationships entirely inside rect (both edge points inside)
      const selRels: string[] = []
      relationships.forEach((r) => {
        const from = getTablePosition(r.fromTableId)
        const to = getTablePosition(r.toTableId)
        if (!from || !to) return
        const pts = drawRelationshipLine(from, to, r.fromCardinality, r.toCardinality)
        if (pts.fromEdgeX >= x1 && pts.fromEdgeX <= x2 && pts.fromEdgeY >= y1 && pts.fromEdgeY <= y2 && pts.toEdgeX >= x1 && pts.toEdgeX <= x2 && pts.toEdgeY >= y1 && pts.toEdgeY <= y2) selRels.push(r.id)
      })

      // Attribute links selection
      const selALinks: string[] = []
      attributeLinks.forEach((l) => {
        const fromTable = getTablePosition(l.fromTableId)
        const toTable = getTablePosition(l.toTableId)
        if (!fromTable || !toTable) return
        const attr = attributes.find((a) => a.id === l.attrId)
        if (!attr) return
        const fromTableCenter = { x: fromTable.x + ENTITY_WIDTH / 2, y: fromTable.y + ENTITY_HEIGHT / 2 }
        const fromOffset = attributeOffsets[attr.id]
        const fromPos = fromOffset ? { x: fromTableCenter.x + fromOffset.x, y: fromTableCenter.y + fromOffset.y } : getAttributePosition(fromTable, getTableAttributes(l.fromTableId).findIndex((a) => a.id === attr.id), getTableAttributes(l.fromTableId).length)
        let toPos = { x: toTable.x + ENTITY_WIDTH / 2, y: toTable.y + ENTITY_HEIGHT / 2 }
        if (l.targetAttrId) {
          const targetAttr = attributes.find((a) => a.id === l.targetAttrId)
          if (targetAttr) {
            const targetIndex = getTableAttributes(l.toTableId).findIndex((a) => a.id === targetAttr.id)
            toPos = getAttributePosition(toTable, targetIndex, getTableAttributes(l.toTableId).length)
          }
        }
        if (fromPos.x >= x1 && fromPos.x <= x2 && fromPos.y >= y1 && fromPos.y <= y2 && toPos.x >= x1 && toPos.x <= x2 && toPos.y >= y1 && toPos.y <= y2) selALinks.push(l.id)
      })

      setSelectedEntities(selEntities)
      setSelectedAttributes(selAttrs)
      setSelectedRelationshipIds(selRels)
      setSelectedAttributeLinkIds(selALinks)

      setMarquee({ active: false, start: null, end: null })
    }

    window.addEventListener("mouseup", onUp)
    return () => window.removeEventListener("mouseup", onUp)
  }, [marquee, tables, attributes, attributeOffsets, relationships, attributeLinks, zoom, pan])

  // Keyboard handler for Delete key
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return
      // Delete selected entities
      if (selectedEntities.length > 0) {
        selectedEntities.forEach((id) => deleteEntity(id))
        setSelectedEntities([])
      }

      // Delete selected attributes
      if (selectedAttributes.length > 0) {
        // Remove attributes and cleanup attributeLinks that reference them
        const attrsToRemove = new Set(selectedAttributes)
        const newAttributes = attributes.filter((a) => !attrsToRemove.has(a.id))
        // remove attributeLinks referencing removed attrs (as source or target)
        const newALinks = attributeLinks.filter((l) => !attrsToRemove.has(l.attrId) && !(l.targetAttrId && attrsToRemove.has(l.targetAttrId)))
        // for links removed where attr was FK source, unset FK on attribute
        onAttributesChange(newAttributes.map((a) => ({ ...a })))
        setAttributeLinks(newALinks)
        setSelectedAttributes([])
      }

      // Delete selected relationships (table-to-table)
      if (selectedRelationshipIds.length > 0) {
        setRelationships((prev) => prev.filter((r) => !selectedRelationshipIds.includes(r.id)))
        setSelectedRelationshipIds([])
      }

      // Delete selected attribute links
      if (selectedAttributeLinkIds.length > 0) {
        // unset FK on attribute if link was source
        const removed = new Set(selectedAttributeLinkIds)
        const remainingLinks = attributeLinks.filter((l) => !removed.has(l.id))
        // unset attribute foreign_key_target for any link removed
        const attrsUpdated = attributes.map((a) => {
          if (attributeLinks.some((l) => removed.has(l.id) && l.attrId === a.id)) {
            return { ...a, is_foreign_key: false, foreign_key_target: null }
          }
          return a
        })
        onAttributesChange(attrsUpdated)
        setAttributeLinks(remainingLinks)
        setSelectedAttributeLinkIds([])
      }
    }

    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [selectedEntities, selectedAttributes, selectedRelationshipIds, selectedAttributeLinkIds, attributes, attributeLinks, relationships])

  const downloadAsFormat = (format: "mermaid" | "plantuml") => {
    const erData = generateERDiagramData(tables, attributes)
    let content = ""
    let filename = ""

    if (format === "mermaid") {
      content = generateMermaidERDiagram(erData)
      filename = "er-diagram.mmd"
    } else {
      content = generatePlantUMLERDiagram(erData)
      filename = "er-diagram.puml"
    }

    const blob = new Blob([content], { type: "text/plain" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const copyDiagramJSON = async () => {
    const erData = generateERDiagramData(tables, attributes)
    const jsonString = JSON.stringify(erData, null, 2)
    try {
      await navigator.clipboard.writeText(jsonString)
      alert("Diagrama E-R copiado al portapapeles")
    } catch (err) {
      console.error("Failed to copy:", err)
    }
  }

  const getTablePosition = (tableId: string): Position | null => {
    const table = tables.find((t) => t.id === tableId)
    return table ? { x: table.position_x, y: table.position_y } : null
  }

  const drawRelationshipLine = (fromPos: Position, toPos: Position, fromCard: string, toCard: string) => {
    const fromX = fromPos.x + ENTITY_WIDTH / 2
    const fromY = fromPos.y + ENTITY_HEIGHT / 2
    const toX = toPos.x + ENTITY_WIDTH / 2
    const toY = toPos.y + ENTITY_HEIGHT / 2

    const dx = toX - fromX
    const dy = toY - fromY
    const distance = Math.sqrt(dx * dx + dy * dy)

    const fromEdgeX = fromX + (dx / distance) * (ENTITY_WIDTH / 2)
    const fromEdgeY = fromY + (dy / distance) * (ENTITY_HEIGHT / 2)
    const toEdgeX = toX - (dx / distance) * (ENTITY_WIDTH / 2)
    const toEdgeY = toY - (dy / distance) * (ENTITY_HEIGHT / 2)

    return { fromEdgeX, fromEdgeY, toEdgeX, toEdgeY }
  }

  return (
    <div className="h-full flex flex-col">
      {/* Toolbar */}
      <div className="p-4 bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700 flex items-center space-x-2 flex-wrap gap-2">
        <div className="flex items-center space-x-2">
          {!creatingTable ? (
            <Button
              onClick={() => setCreatingTable(true)}
              variant="outline"
              size="sm"
              className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
            >
              <Plus className="h-4 w-4 mr-2" />
              Nueva Entidad
            </Button>
          ) : (
            <div className="flex items-center space-x-2">
              <Input
                type="text"
                placeholder="Nombre de la entidad"
                value={newTableName}
                onChange={(e) => setNewTableName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addNewTable()}
                className="h-9 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-200"
                autoFocus
              />
              <Button
                onClick={addNewTable}
                size="sm"
                variant="default"
                className="bg-indigo-600 hover:bg-indigo-700"
              >
                Crear
              </Button>
              <Button
                onClick={() => {
                  setCreatingTable(false)
                  setNewTableName("")
                }}
                size="sm"
                variant="outline"
                className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
              >
                Cancelar
              </Button>
            </div>
          )}
        </div>

        <div className="border-l border-gray-300 dark:border-gray-600 h-6 mx-2" />

        <Button
          onClick={() => setZoom((prev) => Math.max(0.5, prev - 0.1))}
          variant="outline"
          size="sm"
          className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
        >
          <ZoomOut className="h-4 w-4" />
        </Button>
        <span className="text-sm text-gray-600 dark:text-gray-400 w-12 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          onClick={() => setZoom((prev) => Math.min(3, prev + 0.1))}
          variant="outline"
          size="sm"
          className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
        >
          <ZoomIn className="h-4 w-4" />
        </Button>

        <div className="border-l border-gray-300 dark:border-gray-600 h-6 mx-2" />

        <div className="relative group">
          <Button
            variant="outline"
            size="sm"
            className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
          >
            <Download className="h-4 w-4 mr-2" />
            Descargar
          </Button>
          <div className="hidden group-hover:block absolute left-0 top-full mt-1 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded shadow-lg z-10">
            <button
              onClick={() => downloadAsFormat("mermaid")}
              className="block w-full text-left px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-600"
            >
              Mermaid
            </button>
            <button
              onClick={() => downloadAsFormat("plantuml")}
              className="block w-full text-left px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-600"
            >
              PlantUML
            </button>
          </div>
        </div>

        <Button
          onClick={copyDiagramJSON}
          variant="outline"
          size="sm"
          className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
        >
          <Copy className="h-4 w-4 mr-2" />
          JSON
        </Button>

        <Button
          onClick={onSyncToBoard}
          size="sm"
          variant="default"
          className="ml-auto bg-green-600 hover:bg-green-700 dark:text-white"
        >
          ✓ Sincronizar al Board
        </Button>
      </div>

      {/* Canvas */}
      <div
        ref={containerRef}
        className="flex-1 bg-gray-50 dark:bg-gray-900 overflow-hidden relative"
        onMouseMove={handleTableDrag}
        onMouseUp={handleTableDragEnd}
        onMouseLeave={handleTableDragEnd}
      >
        {/* Left floating toolbar inside canvas */}
        <div className="absolute left-4 top-8 z-20 bg-white/90 dark:bg-gray-800/90 border rounded p-2 shadow-sm">
          <div className="mb-2 font-semibold text-sm">Herramientas</div>
          <div className="flex flex-col space-y-2">
            <button onClick={() => quickAddEntity()} className="px-2 py-1 bg-indigo-600 text-white rounded text-sm">Añadir Entidad</button>
            <button onClick={() => { setTool("addEntity"); setCreatingTable(true); }} className="px-2 py-1 border rounded text-sm">Nueva Entidad</button>
            <button onClick={() => setTool("addAttribute")} className="px-2 py-1 border rounded text-sm">Añadir Atributo</button>
            <button onClick={() => setTool("connect")} className={tool === "connect" ? "px-2 py-1 rounded text-sm bg-yellow-400" : "px-2 py-1 border rounded text-sm"}>Modo Conectar</button>
            <button onClick={() => setTool("select")} className="px-2 py-1 border rounded text-sm">Seleccionar</button>
          </div>
          <div className="mt-3 text-xs">
            <div className="font-semibold">Cardinalidad</div>
            <div className="flex items-center gap-2 mt-1">
              <button onClick={() => setPlannedFromCard("1")} className={plannedFromCard === "1" ? "px-2 py-0.5 bg-green-600 text-white rounded" : "px-2 py-0.5 border rounded"}>1</button>
              <button onClick={() => setPlannedFromCard("N")} className={plannedFromCard === "N" ? "px-2 py-0.5 bg-red-600 text-white rounded" : "px-2 py-0.5 border rounded"}>N</button>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <button onClick={() => setPlannedToCard("1")} className={plannedToCard === "1" ? "px-2 py-0.5 bg-green-600 text-white rounded" : "px-2 py-0.5 border rounded"}>1</button>
              <button onClick={() => setPlannedToCard("N")} className={plannedToCard === "N" ? "px-2 py-0.5 bg-red-600 text-white rounded" : "px-2 py-0.5 border rounded"}>N</button>
            </div>
          </div>
        </div>
        <svg
          ref={svgRef}
          className="w-full h-full"
          viewBox="0 0 2000 1400"
          preserveAspectRatio="xMidYMid meet"
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            cursor: isConnecting ? "crosshair" : isDragging ? "grabbing" : "grab",
          }}
        >
          {/* Grid */}
          <defs>
            <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#1f2937" strokeWidth="0.5" opacity="0.06" />
            </pattern>

            <linearGradient id="entityGradient" x1="0%" x2="100%">
              <stop offset="0%" stopColor="#f0abfc" stopOpacity="1" />
              <stop offset="100%" stopColor="#f472b6" stopOpacity="1" />
            </linearGradient>

            <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="3" stdDeviation="6" floodColor="#000" floodOpacity="0.15" />
            </filter>

            <marker
              id="arrowhead-1"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 8 4, 0 8" fill="#2563eb" />
            </marker>
            <marker
              id="arrowhead-N"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="3"
              orient="auto"
            >
              <polygon points="0 0, 8 4, 0 8" fill="#ef4444" />
            </marker>
          </defs>
          <rect width="2000" height="1400" fill="url(#grid)" />

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Visible marquee while selecting */}
            {marquee.active && marquee.start && marquee.end && (
              <rect
                x={Math.min(marquee.start.x, marquee.end.x)}
                y={Math.min(marquee.start.y, marquee.end.y)}
                width={Math.abs(marquee.end.x - marquee.start.x)}
                height={Math.abs(marquee.end.y - marquee.start.y)}
                fill="#22c55e"
                fillOpacity={0.12}
                stroke="#22c55e"
                strokeWidth={1.5}
                strokeDasharray="6,4"
                pointerEvents="none"
              />
            )}

            {/* Draw attribute lines */}
            {tables.map((table) => {
              const tableAttrs = getTableAttributes(table.id)
              const tablePos: Position = { x: table.position_x, y: table.position_y }
              return tableAttrs.map((attr, idx) => {
                const attrPos = getAttributePosition(tablePos, idx, tableAttrs.length)
                return (
                  <line
                        key={`line-${table.id}-${attr.id}`}
                        x1={tablePos.x + ENTITY_WIDTH / 2}
                        y1={tablePos.y + ENTITY_HEIGHT / 2}
                        x2={attrPos.x}
                        y2={attrPos.y}
                        stroke="#9ca3af"
                        strokeWidth={selectedAttributes.includes(attr.id) ? 2.2 : 1}
                        strokeLinecap="round"
                        opacity={selectedAttributes.includes(attr.id) ? 1 : 0.6}
                      />
                )
              })
            })}

            {/* Draw relationships */}
            {relationships.map((rel) => {
              const fromPos = getTablePosition(rel.fromTableId)
              const toPos = getTablePosition(rel.toTableId)
              if (!fromPos || !toPos) return null

              const { fromEdgeX, fromEdgeY, toEdgeX, toEdgeY } = drawRelationshipLine(
                fromPos,
                toPos,
                rel.fromCardinality,
                rel.toCardinality
              )

              return (
                <g key={rel.id}>
                  <line
                    x1={fromEdgeX}
                    y1={fromEdgeY}
                    x2={toEdgeX}
                    y2={toEdgeY}
                    stroke={selectedRelationshipIds.includes(rel.id) ? "#06b6d4" : (rel.toCardinality === "1" ? "#2563eb" : "#ef4444")}
                    strokeWidth={selectedRelationshipIds.includes(rel.id) ? 2.6 : 1.8}
                    strokeLinecap="round"
                    opacity={selectedRelationshipIds.includes(rel.id) ? 1 : 0.9}
                    markerEnd={rel.toCardinality === "1" ? "url(#arrowhead-1)" : "url(#arrowhead-N)"}
                  />
                  <text
                    x={fromEdgeX + (toEdgeX - fromEdgeX) * 0.3}
                    y={fromEdgeY + (toEdgeY - fromEdgeY) * 0.3 - 5}
                    fontSize="10"
                    fill="#1f2937"
                    className="dark:fill-gray-200"
                  >
                    {rel.fromCardinality === "1" ? "1" : "N"}
                  </text>
                  <text
                    x={fromEdgeX + (toEdgeX - fromEdgeX) * 0.7}
                    y={fromEdgeY + (toEdgeY - fromEdgeY) * 0.7 + 8}
                    fontSize="10"
                    fill="#1f2937"
                    className="dark:fill-gray-200"
                  >
                    {rel.toCardinality === "1" ? "1" : "N"}
                  </text>
                </g>
              )
            })}

            {/* Draw attribute links */}
            {attributeLinks.map((link) => {
              const fromTable = getTablePosition(link.fromTableId)
              const toTable = getTablePosition(link.toTableId)
              if (!fromTable || !toTable) return null
              const attr = attributes.find((a) => a.id === link.attrId)
              if (!attr) return null
              const fromTableCenter = { x: fromTable.x + ENTITY_WIDTH / 2, y: fromTable.y + ENTITY_HEIGHT / 2 }
              const fromOffset = attributeOffsets[attr.id]
              const fromPos = fromOffset ? { x: fromTableCenter.x + fromOffset.x, y: fromTableCenter.y + fromOffset.y } : getAttributePosition(fromTable, getTableAttributes(link.fromTableId).findIndex((a) => a.id === attr.id), getTableAttributes(link.fromTableId).length)
              // target pos: try target attribute else table center
              let toPos = { x: toTable.x + ENTITY_WIDTH / 2, y: toTable.y + ENTITY_HEIGHT / 2 }
              if (link.targetAttrId) {
                const targetAttr = attributes.find((a) => a.id === link.targetAttrId)
                if (targetAttr) {
                  const targetTableCenter = { x: toTable.x + ENTITY_WIDTH / 2, y: toTable.y + ENTITY_HEIGHT / 2 }
                  const targetIndex = getTableAttributes(link.toTableId).findIndex((a) => a.id === targetAttr.id)
                  toPos = getAttributePosition(toTable, targetIndex, getTableAttributes(link.toTableId).length)
                }
              }

              return (
                <g key={link.id}>
                  <line x1={fromPos.x} y1={fromPos.y} x2={toPos.x} y2={toPos.y} stroke={selectedAttributeLinkIds.includes(link.id) ? "#06b6d4" : "#60a5fa"} strokeWidth={selectedAttributeLinkIds.includes(link.id) ? 2.4 : 1.6} strokeLinecap="round" opacity={0.95} markerEnd={"url(#arrowhead-1)"} />
                  <text x={fromPos.x + (toPos.x - fromPos.x) * 0.25} y={fromPos.y + (toPos.y - fromPos.y) * 0.25 - 6} fontSize="9" fill="#0f172a" className="dark:fill-gray-200">{link.fromCard === "1" ? "1" : "N"}</text>
                  <text x={fromPos.x + (toPos.x - fromPos.x) * 0.75} y={fromPos.y + (toPos.y - fromPos.y) * 0.75 + 6} fontSize="9" fill="#0f172a" className="dark:fill-gray-200">{link.toCard === "1" ? "1" : "N"}</text>
                </g>
              )
            })}

            {/* Draw entities */}
            {tables.map((table) => (
              <g key={`entity-${table.id}`}>
                <rect
                  x={table.position_x}
                  y={table.position_y}
                  width={ENTITY_WIDTH}
                  height={ENTITY_HEIGHT}
                  fill={selectedEntities.includes(table.id) ? "#fbbf24" : "url(#entityGradient)"}
                  stroke={selectedEntities.includes(table.id) ? "#b45309" : "#9f1239"}
                  strokeWidth={selectedEntities.includes(table.id) ? "3" : "2"}
                  rx="8"
                  filter="url(#shadow)"
                  className="cursor-move transition-opacity duration-150 hover:opacity-95"
                  onMouseDown={(e) => {
                    // If toolbar connect mode for tables, start or complete a connection using planned cards
                    if (tool === "connect" && connectTarget === "table") {
                      e.stopPropagation()
                      if (!isConnecting) {
                        // start from this table with plannedFromCard
                        startConnection(table.id, plannedFromCard)
                      } else {
                        // complete connection to this table with plannedToCard
                        completeConnection(table.id, plannedToCard)
                      }
                      return
                    }

                    if (isConnecting) {
                      // Si estamos conectando desde otro flujo, hacer clic para completar la conexión
                      e.stopPropagation()
                      completeConnection(table.id, "1")
                      return
                    }

                    handleTableDragStart(table.id, e as any)
                  }}
                />
                <text
                  x={table.position_x + ENTITY_WIDTH / 2}
                  y={table.position_y + 25}
                  textAnchor="middle"
                  fontSize="14"
                  fontWeight="bold"
                  fill="#1f2937"
                  className="dark:fill-gray-900"
                  style={{ userSelect: "none", pointerEvents: "none" }}
                >
                  {table.name}
                </text>

                {/* Draw attributes */}
                {getTableAttributes(table.id).map((attr, idx) => {
                  const tablePos: Position = { x: table.position_x, y: table.position_y }
                  const defaultAttrPos = getAttributePosition(tablePos, idx, getTableAttributes(table.id).length)
                  const tableCenter = { x: table.position_x + ENTITY_WIDTH / 2, y: table.position_y + ENTITY_HEIGHT / 2 }
                  const override = attributeOffsets[attr.id]
                  const attrPos = override ? { x: tableCenter.x + override.x, y: tableCenter.y + override.y } : defaultAttrPos
                  const isKey = attr.is_primary_key
                  const isForeignKey = attr.is_foreign_key

                  return (
                    <g key={`attr-${attr.id}`}>
                      <ellipse
                        cx={attrPos.x}
                        cy={attrPos.y}
                        rx={ATTRIBUTE_RADIUS}
                        ry={ATTRIBUTE_RADIUS * 0.6}
                        fill={isForeignKey ? "#bfdbfe" : "#d8b4fe"}
                        stroke={isForeignKey ? "#1e40af" : "#6d28d9"}
                        strokeWidth={isKey ? "2" : "1.2"}
                        className="transition-opacity duration-150 hover:opacity-90 cursor-grab"
                        onMouseDown={(e) => handleAttributeDragStart(attr.id, table.id, e as any)}
                      />
                      <text
                        x={attrPos.x}
                        y={attrPos.y + 3}
                        textAnchor="middle"
                        fontSize="9"
                        fontWeight={isKey ? "bold" : "normal"}
                        fill="white"
                        textDecoration={isKey ? "underline" : "none"}
                        style={{ userSelect: "none", pointerEvents: "none" }}
                      >
                        {attr.name}
                      </text>
                      {isKey && (
                        <text
                          x={attrPos.x}
                          y={attrPos.y - 12}
                          textAnchor="middle"
                          fontSize="10"
                        >
                          🟡
                        </text>
                      )}
                    </g>
                  )
                })}

                {/* Cardinal buttons */}
                <g>
                  {/* 1 Cardinal */}
                  <circle
                    cx={table.position_x - 15}
                    cy={table.position_y + ENTITY_HEIGHT / 2}
                    r="8"
                    fill="#10b981"
                    stroke="#059669"
                    strokeWidth="1.5"
                    className="cursor-pointer hover:opacity-80"
                    onClick={() => startConnection(table.id, "1")}
                  />
                  <text
                    x={table.position_x - 15}
                    y={table.position_y + ENTITY_HEIGHT / 2 + 3}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="bold"
                    fill="white"
                    style={{ userSelect: "none", pointerEvents: "none" }}
                  >
                    1
                  </text>

                  {/* N Cardinal */}
                  <circle
                    cx={table.position_x + ENTITY_WIDTH + 15}
                    cy={table.position_y + ENTITY_HEIGHT / 2}
                    r="8"
                    fill="#ef4444"
                    stroke="#dc2626"
                    strokeWidth="1.5"
                    className="cursor-pointer hover:opacity-80"
                    onClick={() => startConnection(table.id, "N")}
                  />
                  <text
                    x={table.position_x + ENTITY_WIDTH + 15}
                    y={table.position_y + ENTITY_HEIGHT / 2 + 3}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="bold"
                    fill="white"
                    style={{ userSelect: "none", pointerEvents: "none" }}
                  >
                    N
                  </text>

                  {/* Delete button */}
                  <circle
                    cx={table.position_x + ENTITY_WIDTH / 2}
                    cy={table.position_y + ENTITY_HEIGHT + 12}
                    r="6"
                    fill="#6b7280"
                    stroke="#4b5563"
                    strokeWidth="1"
                    className="cursor-pointer hover:fill-red-600"
                    onClick={() => deleteEntity(table.id)}
                  />
                  <text
                    x={table.position_x + ENTITY_WIDTH / 2}
                    y={table.position_y + ENTITY_HEIGHT + 15}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight="bold"
                    fill="white"
                    style={{ userSelect: "none", pointerEvents: "none" }}
                  >
                    ×
                  </text>
                </g>
              </g>
            ))}

            {/* Draw connection line while connecting */}
            {isConnecting && connectingFrom && (
              <line
                x1={
                  (getTablePosition(connectingFrom)?.x || 0) +
                  ENTITY_WIDTH / 2 +
                      (connectingFromCardinality === "1" ? -50 : 50)
                }
                y1={(getTablePosition(connectingFrom)?.y || 0) + ENTITY_HEIGHT / 2}
                x2={mousePosition.x}
                y2={mousePosition.y}
                stroke="#fbbf24"
                strokeWidth="2"
                strokeDasharray="5,5"
                style={{ pointerEvents: "none" }}
              />
            )}

            {isAttributeConnecting && connectingAttributeId && connectingAttributeTableId && (
              <line
                x1={
                  (() => {
                    const table = getTablePosition(connectingAttributeTableId)
                    if (!table) return 0
                    const center = { x: table.x + ENTITY_WIDTH / 2, y: table.y + ENTITY_HEIGHT / 2 }
                    const off = attributeOffsets[connectingAttributeId]
                    return off ? center.x + off.x : getAttributePosition(table, getTableAttributes(connectingAttributeTableId).findIndex((a) => a.id === connectingAttributeId), getTableAttributes(connectingAttributeTableId).length).x
                  })()
                }
                y1={
                  (() => {
                    const table = getTablePosition(connectingAttributeTableId)
                    if (!table) return 0
                    const center = { x: table.x + ENTITY_WIDTH / 2, y: table.y + ENTITY_HEIGHT / 2 }
                    const off = attributeOffsets[connectingAttributeId]
                    return off ? center.y + off.y : getAttributePosition(table, getTableAttributes(connectingAttributeTableId).findIndex((a) => a.id === connectingAttributeId), getTableAttributes(connectingAttributeTableId).length).y
                  })()
                }
                x2={mousePosition.x}
                y2={mousePosition.y}
                stroke="#60a5fa"
                strokeWidth="2"
                strokeDasharray="4,4"
                style={{ pointerEvents: "none" }}
              />
            )}
          </g>
        </svg>
      </div>

      {/* Legend */}
      <div className="p-2 bg-white dark:bg-gray-800 border-t dark:border-gray-700 text-xs text-gray-600 dark:text-gray-300">
        <div className="flex items-center space-x-4 flex-wrap">
          <span className="font-semibold">
            📊 {tables.length} entidades • {attributes.length} atributos
          </span>
          <span>🟡 Clave Primaria</span>
          <span>🟦 Clave Foránea</span>
          <span>🖱️ Arrastra para mover</span>
          <span>🟢 Verde = Cardinal 1 | 🔴 Rojo = Cardinal N</span>
          <span>⊙ Rueda para zoom | Ctrl+Click para pan</span>
        </div>
      </div>
    </div>
  )
}
