"use client"

import { useState, useRef, useEffect, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Copy, Download, FolderOpen, Image, MousePointer2, Printer, Save, Type, ZoomIn, ZoomOut } from "lucide-react"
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

const ENTITY_WIDTH = 96
const ENTITY_HEIGHT = 58
const ATTRIBUTE_RADIUS_X = 36
const ATTRIBUTE_RADIUS_Y = 22
const CANVAS_WIDTH = 2000
const CANVAS_HEIGHT = 1400

const TOP_RULER_TICKS = Array.from({ length: 21 }, (_, index) => index * 100)
const LEFT_RULER_TICKS = Array.from({ length: 15 }, (_, index) => index * 100)

const GENERAL_SHAPES = ["rectangle", "ellipse", "triangle", "diamond", "hexagon", "line"] as const
const CONNECTOR_SHAPES = ["right", "down", "elbow"] as const

const ENTITY_LAYOUTS: Record<"left" | "center" | "right", Array<{ x: number; y: number }>> = {
  left: [
    { x: -96, y: -18 },
    { x: 0, y: -92 },
    { x: -96, y: 52 },
    { x: -20, y: 92 },
    { x: -96, y: -116 },
  ],
  center: [
    { x: -96, y: -18 },
    { x: 0, y: -92 },
    { x: 96, y: -18 },
    { x: -96, y: 52 },
    { x: 96, y: 52 },
  ],
  right: [
    { x: 96, y: -18 },
    { x: 0, y: -92 },
    { x: 96, y: 52 },
    { x: 20, y: 92 },
    { x: 96, y: -116 },
  ],
}

export function ERDiagramVisual({ tables, attributes, onExport }: ERDiagramVisualProps) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState<Position>({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState<Position>({ x: 0, y: 0 })
  const svgRef = useRef<SVGSVGElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const spaceRef = useRef(false)
  const erData = useMemo(() => generateERDiagramData(tables, attributes), [tables, attributes])
  const stats = useMemo(() => getERDiagramStats(erData), [erData])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    const handleWheel = (e: WheelEvent) => {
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
      if (e.code === "Space") {
        e.preventDefault()
        spaceRef.current = true
      }
    }

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        spaceRef.current = false
      }
    }

    container.addEventListener("wheel", handleWheel, { passive: false })
    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("keyup", handleKeyUp)
    return () => {
      container.removeEventListener("wheel", handleWheel)
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("keyup", handleKeyUp)
    }
  }, [])


  // Create diagram entities
  const diagramEntities: DiagramEntity[] = useMemo(
    () =>
      tables.map((table) => {
        const attrs = attributes.filter((a) => a.table_id === table.id).sort((a, b) => a.position - b.position)

        return {
          table,
          attrs,
          position: { x: table.position_x, y: table.position_y },
        }
      }),
    [tables, attributes],
  )

  // Get all relationships
  const relationships = useMemo(
    () =>
      attributes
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
        }),
    [attributes, tables],
  )

  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if ((e.button === 0 && (e.ctrlKey || spaceRef.current)) || e.button === 1) {
      e.preventDefault()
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

  // Get attribute position around entity (side-aware layout)
  const getAttributePosition = (entityPos: Position, attrIndex: number, totalAttrs: number) => {
    const entityCenterX = entityPos.x + ENTITY_WIDTH / 2
    const entityCenterY = entityPos.y + ENTITY_HEIGHT / 2
    const side: "left" | "center" | "right" =
      entityCenterX < CANVAS_WIDTH / 2 - 80 ? "left" : entityCenterX > CANVAS_WIDTH / 2 + 80 ? "right" : "center"

    const preset = ENTITY_LAYOUTS[side]
    if (totalAttrs > 0 && totalAttrs <= preset.length) {
      const point = preset[attrIndex]
      if (point) {
        return {
          x: entityCenterX + point.x,
          y: entityCenterY + point.y,
        }
      }
    }

    const angle = (attrIndex / Math.max(totalAttrs, 1)) * 2 * Math.PI - Math.PI / 2
    return {
      x: entityCenterX + Math.cos(angle) * 92,
      y: entityCenterY + Math.sin(angle) * 92,
    }
  }

  // Draw line from entity to attribute
  const getAttributeLine = (entityPos: Position, attrPos: Position) => {
    const ex = entityPos.x + ENTITY_WIDTH / 2
    const ey = entityPos.y + ENTITY_HEIGHT / 2
    return `M ${ex} ${ey} L ${attrPos.x} ${attrPos.y}`
  }

  // Draw line from FK attribute to target table
  const getRelationshipLine = (attrPos: Position, targetTablePos: Position) => {
    const tx = targetTablePos.x + ENTITY_WIDTH / 2
    const ty = targetTablePos.y + ENTITY_HEIGHT / 2
    return `M ${attrPos.x} ${attrPos.y} L ${tx} ${ty}`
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
    <div className="flex h-full min-h-0 flex-col bg-[#eceff3] text-slate-900 dark:bg-slate-950 dark:text-slate-50">
      <div className="flex items-center gap-2 border-b border-slate-300 bg-white/95 px-3 py-2 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center gap-2 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm">
          <span className="h-3 w-3 rounded-full border border-white/70 bg-white/90" />
          Sin título_0
        </div>
        <div className="h-6 w-px bg-slate-300 dark:bg-slate-700" />
        <div className="flex flex-wrap items-center gap-1">
          {([
            [FolderOpen, "Abrir"],
            [Save, "Guardar"],
            [Printer, "Imprimir"],
          ] as const).map(([Icon, label]) => (
            <Button key={label} variant="ghost" size="sm" className="h-9 gap-2 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
              <Icon className="h-4 w-4" />
              {label}
            </Button>
          ))}
        </div>
        <div className="h-6 w-px bg-slate-300 dark:bg-slate-700" />
        <div className="flex flex-wrap items-center gap-1">
          {([
            [MousePointer2, "Seleccionar"],
            [Image, "Imagen"],
            [Type, "Texto"],
          ] as const).map(([Icon, label]) => (
            <Button key={label} variant="ghost" size="sm" className="h-9 gap-2 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
              <Icon className="h-4 w-4" />
              {label}
            </Button>
          ))}
        </div>
        <div className="h-6 w-px bg-slate-300 dark:bg-slate-700" />
        <div className="flex items-center gap-1">
          <Button
            onClick={() => setZoom((prev) => Math.max(0.5, prev - 0.1))}
            variant="outline"
            size="sm"
            className="h-9 gap-2 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ZoomOut className="h-4 w-4" />
          </Button>
          <div className="min-w-14 rounded border border-slate-300 bg-white px-2 py-1 text-center text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
            {Math.round(zoom * 100)}%
          </div>
          <Button
            onClick={() => setZoom((prev) => Math.min(3, prev + 0.1))}
            variant="outline"
            size="sm"
            className="h-9 gap-2 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button onClick={copyDiagramJSON} variant="ghost" size="sm" className="h-9 px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            <Copy className="mr-2 h-4 w-4" />
            JSON
          </Button>
          <div className="group relative">
            <Button variant="outline" size="sm" className="h-9 gap-2 bg-white px-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <Download className="h-4 w-4" />
              Descargar
            </Button>
            <div className="invisible absolute left-0 top-full z-20 mt-1 min-w-40 overflow-hidden rounded-md border border-slate-300 bg-white shadow-lg opacity-0 transition group-hover:visible group-hover:opacity-100 dark:border-slate-700 dark:bg-slate-900">
              <button onClick={() => downloadDiagram()} className="block w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
                SVG
              </button>
              <button onClick={() => downloadAsFormat("mermaid")} className="block w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
                Mermaid
              </button>
              <button onClick={() => downloadAsFormat("plantuml")} className="block w-full px-3 py-2 text-left text-xs text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800">
                PlantUML
              </button>
            </div>
          </div>
          <Button variant="outline" size="sm" className="h-9 gap-2 bg-white px-3 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
            <Printer className="h-4 w-4" />
            Comprar
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden w-28 shrink-0 flex-col border-r border-slate-300 bg-white/90 dark:border-slate-800 dark:bg-slate-900/85 xl:flex">
          <div className="border-b border-slate-200 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Formas generales
          </div>
          <div className="grid grid-cols-3 gap-2 p-3">
            {GENERAL_SHAPES.map((shape) => (
              <button
                key={shape}
                type="button"
                className="flex h-7 items-center justify-center rounded border border-slate-200 bg-white text-blue-500 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-950 dark:text-blue-300 dark:hover:border-blue-400 dark:hover:bg-slate-900"
                aria-label={shape}
                title={shape}
              >
                {shape === "rectangle" && <span className="h-4 w-4 border-2 border-current" />}
                {shape === "ellipse" && <span className="h-4 w-4 rounded-full border-2 border-current" />}
                {shape === "triangle" && <span className="h-0 w-0 border-l-[8px] border-r-[8px] border-b-[14px] border-l-transparent border-r-transparent border-b-current" />}
                {shape === "diamond" && <span className="h-4 w-4 rotate-45 border-2 border-current" />}
                {shape === "hexagon" && <span className="relative h-3 w-4 border-y-2 border-current before:absolute before:left-0 before:top-[-4px] before:h-0 before:w-0 before:border-l-[8px] before:border-r-[8px] before:border-b-[4px] before:border-l-transparent before:border-r-transparent before:border-b-current after:absolute after:bottom-[-4px] after:left-0 after:h-0 after:w-0 after:border-l-[8px] after:border-r-[8px] after:border-t-[4px] after:border-l-transparent after:border-r-transparent after:border-t-current" />}
                {shape === "line" && <span className="h-[2px] w-4 bg-current" />}
              </button>
            ))}
          </div>
          <div className="border-t border-slate-200 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Conectores
          </div>
          <div className="grid grid-cols-2 gap-2 p-3">
            {CONNECTOR_SHAPES.map((shape) => (
              <button
                key={shape}
                type="button"
                className="flex h-7 items-center justify-center rounded border border-slate-200 bg-white text-blue-500 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-950 dark:text-blue-300 dark:hover:border-blue-400 dark:hover:bg-slate-900"
                aria-label={shape}
                title={shape}
              >
                {shape === "right" && <span className="relative h-0.5 w-4 bg-current after:absolute after:right-0 after:top-[-4px] after:h-0 after:w-0 after:border-l-[6px] after:border-t-[4px] after:border-b-[4px] after:border-l-current after:border-t-transparent after:border-b-transparent" />}
                {shape === "down" && <span className="relative h-4 w-0.5 bg-current after:absolute after:bottom-0 after:left-[-4px] after:h-0 after:w-0 after:border-t-[6px] after:border-l-[4px] after:border-r-[4px] after:border-t-current after:border-l-transparent after:border-r-transparent" />}
                {shape === "elbow" && <span className="relative h-4 w-4 border-b-2 border-l-2 border-current" />}
              </button>
            ))}
          </div>
        </aside>

        <main className="relative flex-1 overflow-hidden bg-[#f7f7f5]">
          <div className="absolute left-8 right-0 top-0 z-20 h-7 border-b border-slate-300 bg-[#f0f0ec]/95 text-[10px] text-slate-500 shadow-sm dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-400">
            <div className="relative h-full">
              {TOP_RULER_TICKS.map((tick) => (
                <span
                  key={`top-${tick}`}
                  className="absolute top-0 -translate-x-1/2 px-0.5 pt-0.5"
                  style={{ left: `${(tick / CANVAS_WIDTH) * 100}%` }}
                >
                  {tick}
                </span>
              ))}
            </div>
          </div>

          <div className="absolute bottom-7 left-0 top-7 z-20 w-8 border-r border-slate-300 bg-[#f0f0ec]/95 text-[10px] text-slate-500 shadow-sm dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-400">
            <div className="relative h-full">
              {LEFT_RULER_TICKS.map((tick) => (
                <span
                  key={`left-${tick}`}
                  className="absolute right-1 -translate-y-1/2 pr-0.5 text-right"
                  style={{ top: `${(tick / CANVAS_HEIGHT) * 100}%` }}
                >
                  {tick}
                </span>
              ))}
            </div>
          </div>

          <div ref={containerRef} className="absolute inset-0 overflow-hidden pt-7 pl-8 pb-7">
            <div
              className="absolute inset-0 bg-[linear-gradient(to_right,rgba(148,163,184,0.12)_1px,transparent_1px),linear-gradient(to_bottom,rgba(148,163,184,0.12)_1px,transparent_1px)] bg-[size:20px_20px]"
              aria-hidden="true"
            />

            <svg
              ref={svgRef}
              className="absolute inset-0 z-10 h-full w-full cursor-grab active:cursor-grabbing"
              viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
              preserveAspectRatio="xMinYMin meet"
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
              onContextMenu={(e) => e.preventDefault()}
            >
              <rect width={CANVAS_WIDTH} height={CANVAS_HEIGHT} fill="transparent" />

              <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                {diagramEntities.map((entity) =>
                  entity.attrs.map((attr, idx) => {
                    const attrPos = getAttributePosition(entity.position, idx, entity.attrs.length)
                    return (
                      <path
                        key={`line-${entity.table.id}-${attr.id}`}
                        d={getAttributeLine(entity.position, attrPos)}
                        stroke="#b6b6b6"
                        strokeWidth="1.2"
                        fill="none"
                      />
                    )
                  }),
                )}

                {relationships.map((rel, idx) => {
                  const targetEntity = diagramEntities.find((e) => e.table.id === rel.targetTable?.id)
                  if (!targetEntity || !rel.sourceAttr) return null

                  const sourceEntity = diagramEntities.find((e) => e.table.id === rel.sourceTable?.id)
                  if (!sourceEntity) return null

                  const sourceAttrIdx = sourceEntity.attrs.findIndex((a) => a.id === rel.sourceAttr.id)
                  if (sourceAttrIdx === -1) return null

                  const attrPos = getAttributePosition(sourceEntity.position, sourceAttrIdx, sourceEntity.attrs.length)

                  return (
                    <path
                      key={`rel-line-${idx}`}
                      d={getRelationshipLine(attrPos, targetEntity.position)}
                      stroke="#9ca3af"
                      strokeWidth="1.25"
                      fill="none"
                    />
                  )
                })}

                {diagramEntities.map((entity) => (
                  <g key={`entity-${entity.table.id}`}>
                    <rect
                      x={entity.position.x}
                      y={entity.position.y}
                      width={ENTITY_WIDTH}
                      height={ENTITY_HEIGHT}
                      fill="#ffffff"
                      stroke="#262626"
                      strokeWidth="1.6"
                      rx="1.5"
                    />
                    <text
                      x={entity.position.x + ENTITY_WIDTH / 2}
                      y={entity.position.y + ENTITY_HEIGHT / 2 + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="500"
                      fill="#222222"
                      style={{ userSelect: "none", pointerEvents: "none" }}
                    >
                      {entity.table.name}
                    </text>
                  </g>
                ))}

                {diagramEntities.map((entity) =>
                  entity.attrs.map((attr, idx) => {
                    const attrPos = getAttributePosition(entity.position, idx, entity.attrs.length)
                    const isKey = attr.is_primary_key
                    const isForeignKey = attr.is_foreign_key

                    return (
                      <g key={`attr-${attr.id}`}>
                        <ellipse
                          cx={attrPos.x}
                          cy={attrPos.y}
                          rx={ATTRIBUTE_RADIUS_X}
                          ry={ATTRIBUTE_RADIUS_Y}
                          fill={isForeignKey ? "#f8fafc" : "#ffffff"}
                          stroke="#262626"
                          strokeWidth={isKey ? "1.8" : "1.4"}
                        />
                        <text
                          x={attrPos.x}
                          y={attrPos.y + 3}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight={isKey ? "600" : "400"}
                          fill="#222222"
                          textDecoration={isKey ? "underline" : "none"}
                          style={{ userSelect: "none", pointerEvents: "none" }}
                        >
                          {attr.name}
                        </text>
                      </g>
                    )
                  }),
                )}
              </g>
            </svg>

            <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between border-t border-slate-300 bg-white/95 px-3 py-1.5 text-[11px] text-slate-600 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-300">
              <div className="flex items-center gap-4 overflow-hidden">
                <span className="whitespace-nowrap">[Seleccionar] Haga clic izquierdo en el objeto</span>
                <span className="whitespace-nowrap">[Mover] Haga clic y arrastre objetos</span>
                <span className="whitespace-nowrap">[Zoom] Ctrl + rueda del ratón</span>
              </div>
              <div className="whitespace-nowrap font-medium">
                {Math.round(zoom * 100)}% · {stats.totalTables} entidades · {relationships.length} relaciones
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
