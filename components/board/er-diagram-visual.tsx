"use client"

import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Copy, Download, ZoomIn, ZoomOut } from "lucide-react"
import { type SchemaTable, type TableAttribute } from "@/lib/supabase"
import { generateMermaidERDiagram, generatePlantUMLERDiagram, generateERDiagramData, getERDiagramStats } from "@/lib/er-utils"

interface ERDiagramVisualProps {
  tables: SchemaTable[]
  attributes: TableAttribute[]
  onExport?: () => string
}

interface Position {
  x: number
  y: number
}

interface DiagramEntity {
  table: SchemaTable
  attrs: TableAttribute[]
  position: Position
}

const ENTITY_WIDTH = 120
const ENTITY_HEIGHT = 60
const ATTRIBUTE_RADIUS = 35
const ATTRIBUTE_SPACING = 80
const RELATIONSHIP_SIZE = 50

export function ERDiagramVisual({ tables, attributes, onExport }: ERDiagramVisualProps) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Position>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState<Position>({ x: 0, y: 0 })
  const svgRef = useRef<SVGSVGElement>(null)

  // Create diagram entities
  const diagramEntities: DiagramEntity[] = tables.map((table) => {
    const attrs = attributes
      .filter((a) => a.table_id === table.id)
      .sort((a, b) => a.position - b.position)
    
    return {
      table,
      attrs,
      position: { x: table.position_x, y: table.position_y },
    }
  })

  // Get all relationships
  const relationships = attributes
    .filter((a) => a.is_foreign_key && a.foreign_key_target)
    .map((a) => {
      const sourceTable = tables.find((t) => t.id === a.table_id)
      const targetAttr = attributes.find((t) => t.id === a.foreign_key_target)
      const targetTable = targetAttr ? tables.find((t) => t.id === targetAttr.table_id) : undefined

      return {
        sourceAttr: a,
        sourceTable,
        targetAttr,
        targetTable,
        relationshipName: `Rel`,
      }
    })

  // Mouse wheel zoom
  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault()
    const delta = e.deltaY > 0 ? 0.9 : 1.1
    setZoom((prev) => Math.max(0.5, Math.min(3, prev * delta)))
  }

  // Pan handling
  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button === 2 || e.ctrlKey) {
      setIsDragging(true)
      setDragStart({ x: e.clientX, y: e.clientY })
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
  }

  const handleMouseUp = () => {
    setIsDragging(false)
  }

  // Get attribute position around entity (circular layout)
  const getAttributePosition = (entityPos: Position, attrIndex: number, totalAttrs: number) => {
    const angle = (attrIndex / totalAttrs) * 2 * Math.PI - Math.PI / 2
    const x = entityPos.x + ENTITY_WIDTH / 2 + Math.cos(angle) * ATTRIBUTE_SPACING
    const y = entityPos.y + ENTITY_HEIGHT / 2 + Math.sin(angle) * ATTRIBUTE_SPACING
    return { x, y }
  }

  // Get relationship position (midpoint between two entities)
  const getRelationshipPosition = (sourcePos: Position, targetPos: Position) => {
    return {
      x: (sourcePos.x + targetPos.x) / 2,
      y: (sourcePos.y + targetPos.y) / 2,
    }
  }

  // Draw line from entity to attribute
  const getAttributeLine = (entityPos: Position, attrPos: Position) => {
    const ex = entityPos.x + ENTITY_WIDTH / 2
    const ey = entityPos.y + ENTITY_HEIGHT / 2
    return `M ${ex} ${ey} L ${attrPos.x} ${attrPos.y}`
  }

  // Draw line between entities through relationship
  const getRelationshipLine = (sourcePos: Position, targetPos: Position, relationshipPos: Position) => {
    const sx = sourcePos.x + ENTITY_WIDTH / 2
    const sy = sourcePos.y + ENTITY_HEIGHT / 2
    const tx = targetPos.x + ENTITY_WIDTH / 2
    const ty = targetPos.y + ENTITY_HEIGHT / 2
    return {
      source: `M ${sx} ${sy} L ${relationshipPos.x - RELATIONSHIP_SIZE / 2} ${relationshipPos.y}`,
      target: `M ${relationshipPos.x + RELATIONSHIP_SIZE / 2} ${relationshipPos.y} L ${tx} ${ty}`,
    }
  }

  const downloadDiagram = () => {
    if (!svgRef.current) return

    const svg = svgRef.current.cloneNode(true) as SVGSVGElement
    const bbox = svg.getBBox()
    svg.setAttribute("width", String(bbox.width))
    svg.setAttribute("height", String(bbox.height))
    svg.setAttribute("viewBox", `${bbox.x} ${bbox.y} ${bbox.width} ${bbox.height}`)

    const svgString = new XMLSerializer().serializeToString(svg)
    const blob = new Blob([svgString], { type: "image/svg+xml" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "er-conceptual-diagram.svg"
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  const downloadAsFormat = (format: "mermaid" | "plantuml") => {
    const erData = generateERDiagramData(tables, attributes)
    let content = ""
    let filename = ""

    if (format === "mermaid") {
      content = generateMermaidERDiagram(erData)
      filename = "er-conceptual-diagram.mmd"
    } else {
      content = generatePlantUMLERDiagram(erData)
      filename = "er-conceptual-diagram.puml"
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
    const erData = onExport?.()
    if (erData) {
      try {
        await navigator.clipboard.writeText(erData)
        alert("Diagrama E-R copiado al portapapeles")
      } catch (err) {
        console.error("Failed to copy:", err)
      }
    }
  }

  return (
    <div className="h-full flex flex-col">
      <div className="p-4 bg-white dark:bg-gray-800 shadow-sm border-b dark:border-gray-700 flex items-center space-x-2 flex-wrap gap-2">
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
        <Button
          onClick={copyDiagramJSON}
          variant="outline"
          size="sm"
          className="dark:bg-gray-700 dark:text-gray-200 dark:border-gray-600"
        >
          <Copy className="h-4 w-4 mr-2" />
          JSON
        </Button>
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
              onClick={() => downloadDiagram()}
              className="block w-full text-left px-4 py-2 text-sm hover:bg-gray-100 dark:hover:bg-gray-600"
            >
              SVG
            </button>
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
        <div className="border-l border-gray-300 dark:border-gray-600 h-6 mx-2" />
        <div className="text-xs text-gray-600 dark:text-gray-400">
          {(() => {
            const stats = getERDiagramStats(generateERDiagramData(tables, attributes))
            return (
              <div className="space-y-1">
                <div>📊 {stats.totalTables} entidades • {stats.totalColumns} atributos</div>
                <div>🔑 {stats.totalPKs} PKs • 🔗 {stats.totalFKs} FKs • {stats.totalRelationships} relaciones</div>
              </div>
            )
          })()}
        </div>
        <span className="text-xs text-gray-500 dark:text-gray-400 ml-auto hidden md:inline">
          🖱️ Rueda para zoom | Clic derecho + arrastrar para mover
        </span>
      </div>

      <div className="flex-1 bg-gray-50 dark:bg-gray-900 overflow-hidden relative">
        <svg
          ref={svgRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          viewBox="0 0 2000 1400"
          preserveAspectRatio="xMidYMid meet"
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Grid background */}
          <defs>
            <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#d1d5db" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width="2000" height="1400" fill="url(#grid)" />

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Draw attribute lines first (behind everything) */}
            {diagramEntities.map((entity) =>
              entity.attrs.map((attr, idx) => {
                const attrPos = getAttributePosition(entity.position, idx, entity.attrs.length)
                return (
                  <path
                    key={`line-${entity.table.id}-${attr.id}`}
                    d={getAttributeLine(entity.position, attrPos)}
                    stroke="#d1d5db"
                    strokeWidth="1.5"
                    fill="none"
                  />
                )
              })
            )}

            {/* Draw relationship lines */}
            {relationships.map((rel, idx) => {
              const sourceEntity = diagramEntities.find((e) => e.table.id === rel.sourceTable?.id)
              const targetEntity = diagramEntities.find((e) => e.table.id === rel.targetTable?.id)

              if (!sourceEntity || !targetEntity) return null

              const relPos = getRelationshipPosition(sourceEntity.position, targetEntity.position)
              const lines = getRelationshipLine(sourceEntity.position, targetEntity.position, relPos)

              return (
                <g key={`rel-line-${idx}`}>
                  <path d={lines.source} stroke="#a78bfa" strokeWidth="1.5" fill="none" />
                  <path d={lines.target} stroke="#a78bfa" strokeWidth="1.5" fill="none" />
                </g>
              )
            })}

            {/* Draw entities (rectangles) */}
            {diagramEntities.map((entity) => (
              <g key={`entity-${entity.table.id}`}>
                <rect
                  x={entity.position.x}
                  y={entity.position.y}
                  width={ENTITY_WIDTH}
                  height={ENTITY_HEIGHT}
                  fill="#e879f9"
                  stroke="#be123c"
                  strokeWidth="2"
                  rx="2"
                />
                <text
                  x={entity.position.x + ENTITY_WIDTH / 2}
                  y={entity.position.y + ENTITY_HEIGHT / 2 + 4}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="bold"
                  fill="#1f2937"
                  style={{ userSelect: 'none', pointerEvents: 'none' }}
                >
                  {entity.table.name}
                </text>
              </g>
            ))}

            {/* Draw attributes (ovals) */}
            {diagramEntities.map((entity) =>
              entity.attrs.map((attr, idx) => {
                const attrPos = getAttributePosition(entity.position, idx, entity.attrs.length)
                const isKey = attr.is_primary_key

                return (
                  <g key={`attr-${attr.id}`}>
                    <ellipse
                      cx={attrPos.x}
                      cy={attrPos.y}
                      rx={ATTRIBUTE_RADIUS}
                      ry={ATTRIBUTE_RADIUS * 0.6}
                      fill="#c084fc"
                      stroke="#9333ea"
                      strokeWidth={isKey ? "2.5" : "2"}
                    />
                    <text
                      x={attrPos.x}
                      y={attrPos.y + 4}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={isKey ? "bold" : "normal"}
                      fill="white"
                      textDecoration={isKey ? "underline" : "none"}
                      style={{ userSelect: 'none', pointerEvents: 'none' }}
                    >
                      {attr.name}
                    </text>
                  </g>
                )
              })
            )}

            {/* Draw relationships (diamonds) */}
            {relationships.map((rel, idx) => {
              const sourceEntity = diagramEntities.find((e) => e.table.id === rel.sourceTable?.id)
              const targetEntity = diagramEntities.find((e) => e.table.id === rel.targetTable?.id)

              if (!sourceEntity || !targetEntity) return null

              const relPos = getRelationshipPosition(sourceEntity.position, targetEntity.position)

              return (
                <g key={`rel-${idx}`}>
                  <polygon
                    points={`${relPos.x},${relPos.y - RELATIONSHIP_SIZE / 2} ${relPos.x + RELATIONSHIP_SIZE / 2},${relPos.y} ${relPos.x},${relPos.y + RELATIONSHIP_SIZE / 2} ${relPos.x - RELATIONSHIP_SIZE / 2},${relPos.y}`}
                    fill="#fcd34d"
                    stroke="#b45309"
                    strokeWidth="2"
                  />
                  <text
                    x={relPos.x}
                    y={relPos.y + 4}
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="bold"
                    fill="#1f2937"
                    style={{ userSelect: 'none', pointerEvents: 'none' }}
                  >
                    Rel
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
      </div>

      <div className="p-2 bg-white dark:bg-gray-800 border-t dark:border-gray-700 text-xs text-gray-500 dark:text-gray-400">
        <div className="flex items-center space-x-6">
          <div className="flex items-center space-x-2">
            <div className="w-4 h-3 bg-pink-400 border border-rose-700"></div>
            <span>Entidad</span>
          </div>
          <div className="flex items-center space-x-2">
            <div className="w-4 h-3 rounded-full bg-purple-400 border border-purple-700"></div>
            <span>Atributo</span>
          </div>
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 bg-yellow-300 border border-amber-700" style={{ transform: 'rotate(45deg)' }}></div>
            <span>Relación</span>
          </div>
          <span className="ml-auto">{diagramEntities.length} entidades, {relationships.length} relaciones</span>
        </div>
      </div>
    </div>
  )
}
