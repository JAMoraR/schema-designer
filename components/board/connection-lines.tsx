"use client"

import type React from "react"

import { useEffect, useRef, useCallback } from "react"
import type { SchemaTable, TableAttribute } from "@/lib/supabase"

interface ConnectionLinesProps {
  tables: SchemaTable[]
  attributes: TableAttribute[]
  containerRef: React.RefObject<HTMLDivElement>
}

interface Point {
  x: number
  y: number
}

export function ConnectionLines({ tables, attributes, containerRef }: ConnectionLinesProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const animationFrameRef = useRef<number>()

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

      // Determinar la dirección óptima basada en las posiciones de las tablas
      const fkTableCenterX = fkTable.x + fkTable.width / 2
      const pkTableCenterX = pkTable.x + pkTable.width / 2
      const goingRight = pkTableCenterX > fkTableCenterX

      // Espaciado mínimo obligatorio desde el handle
      const minSpacing = 30

      // Puntos de salida y llegada
      let startPoint: Point
      let endPoint: Point

      if (goingRight) {
        // Salir por la derecha de la tabla FK
        startPoint = {
          x: fkTable.x + fkTable.width,
          y: fkPos.y,
        }
        // Llegar por la izquierda de la tabla PK
        endPoint = {
          x: pkTable.x,
          y: pkPos.y,
        }
      } else {
        // Salir por la izquierda de la tabla FK
        startPoint = {
          x: fkTable.x,
          y: fkPos.y,
        }
        // Llegar por la derecha de la tabla PK
        endPoint = {
          x: pkTable.x + pkTable.width,
          y: pkPos.y,
        }
      }

      // Crear el path con espaciado obligatorio
      let path = `M ${fkPos.x} ${fkPos.y}`

      // Línea horizontal desde el handle hasta el borde de la tabla
      path += ` L ${startPoint.x} ${startPoint.y}`

      // Espaciado obligatorio desde el borde de la tabla
      const spacedX = goingRight ? startPoint.x + minSpacing : startPoint.x - minSpacing
      path += ` L ${spacedX} ${startPoint.y}`

      // Si las Y son diferentes, hacer el giro vertical
      if (Math.abs(startPoint.y - endPoint.y) > 5) {
        path += ` L ${spacedX} ${endPoint.y}`
      }

      // Espaciado obligatorio hacia la tabla destino
      const targetSpacedX = goingRight ? endPoint.x - minSpacing : endPoint.x + minSpacing
      if (Math.abs(spacedX - targetSpacedX) > 10) {
        path += ` L ${targetSpacedX} ${endPoint.y}`
      }

      // Línea hasta el borde de la tabla destino
      path += ` L ${endPoint.x} ${endPoint.y}`

      // Línea final hasta el handle PK
      path += ` L ${pkPos.x} ${pkPos.y}`

      return path
    },
    [getTablePosition],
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
    const timer = setTimeout(scheduleUpdate, 100)
    return () => clearTimeout(timer)
  }, [tables, attributes, scheduleUpdate])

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
    const handleMouseMove = () => scheduleUpdate()
    document.addEventListener("mousemove", handleMouseMove)
    return () => document.removeEventListener("mousemove", handleMouseMove)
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
        zIndex: 5,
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
