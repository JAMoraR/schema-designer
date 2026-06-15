"use client"

import type React from "react"

import { useEffect, useRef, useCallback } from "react"
import type { SchemaTable, TableAttribute } from "@/lib/supabase"

interface ConnectionLinesProps {
  tables: SchemaTable[]
  attributes: TableAttribute[]
  containerRef: React.RefObject<HTMLDivElement | null>
  zoom: number
  pan: { x: number; y: number }
}

interface Point {
  x: number
  y: number
}

export function ConnectionLines({ tables, attributes, containerRef, zoom, pan }: ConnectionLinesProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const animationFrameRef = useRef<number | null>(null)

  const getHandlePosition = useCallback(
    (attributeId: string, handleType: "fk" | "pk"): Point | null => {
      if (!containerRef.current) return null

      const handleElement = containerRef.current.querySelector(
        `[data-attribute-id="${attributeId}"] .handle-${handleType}`,
      )

      if (!handleElement) return null

      const containerRect = containerRef.current.getBoundingClientRect()
      const handleRect = handleElement.getBoundingClientRect()

      const centerX = handleRect.left - containerRect.left + handleRect.width / 2
      const centerY = handleRect.top - containerRect.top + handleRect.height / 2

      return { x: centerX, y: centerY }
    },
    [containerRef],
  )

  const getTablePosition = useCallback(
    (tableId: string): { x: number; y: number; width: number; height: number } | null => {
      if (!containerRef.current) return null

      const tableElement = containerRef.current.querySelector(`[data-table-id="${tableId}"]`)
      if (!tableElement) return null

      const containerRect = containerRef.current.getBoundingClientRect()
      const tableRect = tableElement.getBoundingClientRect()

      return {
        x: tableRect.left - containerRect.left,
        y: tableRect.top - containerRect.top,
        width: tableRect.width,
        height: tableRect.height,
      }
    },
    [containerRef],
  )

  const createSmartPath = useCallback(
    (fkPos: Point, pkPos: Point, fkTableId: string, pkTableId: string): string => {
      const fkTable = getTablePosition(fkTableId)
      const pkTable = getTablePosition(pkTableId)

      if (!fkTable || !pkTable) return `M ${fkPos.x} ${fkPos.y} L ${pkPos.x} ${pkPos.y}`

      // Verificar si una línea recta intersecta con alguna tabla
      const lineIntersectsTable = (x1: number, y1: number, x2: number, y2: number, tableId: string): boolean => {
        const table = getTablePosition(tableId)
        if (!table || tableId === fkTableId || tableId === pkTableId) return false

        // Verificar si el segmento de línea intersecta con el rectángulo de la tabla
        // Usando el algoritmo de intersección línea-rectángulo
        const tableLeft = table.x
        const tableRight = table.x + table.width
        const tableTop = table.y
        const tableBottom = table.y + table.height

        // Si la línea es vertical u horizontal, verificación simple
        if (x1 === x2) {
          // Línea vertical
          const minY = Math.min(y1, y2)
          const maxY = Math.max(y1, y2)
          return x1 >= tableLeft && x1 <= tableRight && maxY >= tableTop && minY <= tableBottom
        }
        
        if (y1 === y2) {
          // Línea horizontal
          const minX = Math.min(x1, x2)
          const maxX = Math.max(x1, x2)
          return y1 >= tableTop && y1 <= tableBottom && maxX >= tableLeft && minX <= tableRight
        }

        return false
      }

      // Obtener todas las tablas para verificar intersecciones
      const allTableIds = tables.map(t => t.id)

      // Calcular las posibles conexiones desde los 4 lados de cada tabla
      const fkSides = {
        left: { x: fkTable.x, y: fkPos.y, dir: 'left' as const },
        right: { x: fkTable.x + fkTable.width, y: fkPos.y, dir: 'right' as const },
        top: { x: fkPos.x, y: fkTable.y, dir: 'top' as const },
        bottom: { x: fkPos.x, y: fkTable.y + fkTable.height, dir: 'bottom' as const }
      }

      const pkSides = {
        left: { x: pkTable.x, y: pkPos.y, dir: 'left' as const },
        right: { x: pkTable.x + pkTable.width, y: pkPos.y, dir: 'right' as const },
        top: { x: pkPos.x, y: pkTable.y, dir: 'top' as const },
        bottom: { x: pkPos.x, y: pkTable.y + pkTable.height, dir: 'bottom' as const }
      }

      // Encontrar la mejor combinación que evite intersecciones
      let minDistance = Infinity
      let bestFkSide = fkSides.right
      let bestPkSide = pkSides.left
      let bestHasIntersection = true

      // Solo considerar lados horizontales (left/right) para mantener el estilo
      const horizontalFkSides = [fkSides.left, fkSides.right]
      const horizontalPkSides = [pkSides.left, pkSides.right]

      horizontalFkSides.forEach(fkSide => {
        horizontalPkSides.forEach(pkSide => {
          // Evitar que los lados se enfrenten directamente si están en direcciones opuestas
          if ((fkSide.dir === 'left' && pkSide.dir === 'right') || 
              (fkSide.dir === 'right' && pkSide.dir === 'left')) {
            // Solo permitir esto si las tablas no se superponen horizontalmente
            const fkRight = fkTable.x + fkTable.width
            const pkRight = pkTable.x + pkTable.width
            const noOverlap = (fkRight < pkTable.x) || (pkRight < fkTable.x)
            if (!noOverlap) return
          }

          const distance = Math.sqrt(
            Math.pow(pkSide.x - fkSide.x, 2) + Math.pow(pkSide.y - fkSide.y, 2)
          )

          // Verificar si hay intersecciones en esta ruta
          const minSpacing = 30
          const fkSpacedX = fkSide.dir === 'right' ? fkSide.x + minSpacing : fkSide.x - minSpacing
          const pkSpacedX = pkSide.dir === 'right' ? pkSide.x + minSpacing : pkSide.x - minSpacing

          let hasIntersection = false
          
          // Verificar cada segmento de la línea
          for (const tableId of allTableIds) {
            // Segmento horizontal desde FK hasta espacio
            if (lineIntersectsTable(fkSide.x, fkSide.y, fkSpacedX, fkSide.y, tableId)) {
              hasIntersection = true
              break
            }
            // Segmento vertical
            if (lineIntersectsTable(fkSpacedX, fkSide.y, fkSpacedX, pkSide.y, tableId)) {
              hasIntersection = true
              break
            }
            // Segmento horizontal medio
            if (lineIntersectsTable(fkSpacedX, pkSide.y, pkSpacedX, pkSide.y, tableId)) {
              hasIntersection = true
              break
            }
            // Segmento horizontal hasta PK
            if (lineIntersectsTable(pkSpacedX, pkSide.y, pkSide.x, pkSide.y, tableId)) {
              hasIntersection = true
              break
            }
          }

          // Priorizar rutas sin intersecciones, luego por distancia
          if (!hasIntersection && bestHasIntersection) {
            minDistance = distance
            bestFkSide = fkSide
            bestPkSide = pkSide
            bestHasIntersection = false
          } else if (hasIntersection === bestHasIntersection && distance < minDistance) {
            minDistance = distance
            bestFkSide = fkSide
            bestPkSide = pkSide
            bestHasIntersection = hasIntersection
          }
        })
      })

      // Espaciado mínimo desde el borde
      const minSpacing = 30

      // Puntos de salida y llegada
      const startPoint = bestFkSide
      const endPoint = bestPkSide

      // Crear el path con espaciado obligatorio
      let path = `M ${fkPos.x} ${fkPos.y}`

      // Línea horizontal desde el handle hasta el borde de la tabla
      path += ` L ${startPoint.x} ${startPoint.y}`

      // Espaciado obligatorio desde el borde de la tabla
      const fkSpacedX = startPoint.dir === 'right' ? startPoint.x + minSpacing : startPoint.x - minSpacing
      path += ` L ${fkSpacedX} ${startPoint.y}`

      // Si las Y son diferentes, hacer el giro vertical
      if (Math.abs(startPoint.y - endPoint.y) > 5) {
        path += ` L ${fkSpacedX} ${endPoint.y}`
      }

      // Espaciado obligatorio hacia la tabla destino
      const pkSpacedX = endPoint.dir === 'right' ? endPoint.x + minSpacing : endPoint.x - minSpacing
      if (Math.abs(fkSpacedX - pkSpacedX) > 10) {
        path += ` L ${pkSpacedX} ${endPoint.y}`
      }

      // Línea hasta el borde de la tabla destino
      path += ` L ${endPoint.x} ${endPoint.y}`

      // Línea final hasta el handle PK
      path += ` L ${pkPos.x} ${pkPos.y}`

      return path
    },
    [getTablePosition, tables],
  )

  const updateConnections = useCallback(() => {
    if (!svgRef.current || !containerRef.current) return

    const svg = svgRef.current

    // Limpiar y recrear definiciones
    svg.innerHTML = `
      <defs>
        <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill="#10b981" />
        </marker>
      </defs>
    `

    const fkRelations = attributes.filter((attr) => attr.is_foreign_key && attr.foreign_key_target)
    if (fkRelations.length === 0) return

    const containerRect = containerRef.current.getBoundingClientRect()
    svg.setAttribute("width", containerRect.width.toString())
    svg.setAttribute("height", containerRect.height.toString())

    fkRelations.forEach((fkAttr) => {
      const targetAttr = attributes.find((attr) => attr.id === fkAttr.foreign_key_target)
      if (!targetAttr) return

      const fkPosition = getHandlePosition(fkAttr.id, "fk")
      const pkPosition = getHandlePosition(targetAttr.id, "pk")

      if (!fkPosition || !pkPosition) return

      const pathString = createSmartPath(fkPosition, pkPosition, fkAttr.table_id, targetAttr.table_id)

      const pathElement = document.createElementNS("http://www.w3.org/2000/svg", "path")
      pathElement.setAttribute("d", pathString)
      pathElement.setAttribute("stroke", "#10b981")
      pathElement.setAttribute("stroke-width", "2")
      pathElement.setAttribute("fill", "none")
      pathElement.setAttribute("marker-end", "url(#arrowhead)")
      pathElement.setAttribute("opacity", "0.9")

      svg.appendChild(pathElement)
    })
  }, [attributes, getHandlePosition, createSmartPath])

  const scheduleUpdate = useCallback(() => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current)
    }
    animationFrameRef.current = requestAnimationFrame(updateConnections)
  }, [updateConnections])

  useEffect(() => {
    const timer = setTimeout(scheduleUpdate, 0)
    return () => clearTimeout(timer)
  }, [tables, attributes, zoom, pan.x, pan.y, scheduleUpdate])

  useEffect(() => {
    if (!containerRef.current) return

    const observer = new MutationObserver(() => scheduleUpdate())
    observer.observe(containerRef.current, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    })

    return () => observer.disconnect()
  }, [scheduleUpdate])

  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
    }
  }, [])

  return (
    <svg
      ref={svgRef}
      className="absolute inset-0 pointer-events-none"
      style={{
        zIndex: 1,
        width: "100%",
        height: "100%",
      }}
    >
      <defs>
        <marker id="arrowhead" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <polygon points="0 0, 8 3, 0 6" fill="#10b981" />
        </marker>
      </defs>
    </svg>
  )
}
