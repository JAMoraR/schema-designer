"use client"

import type React from "react"

import { useState, useRef, useEffect, useCallback, useMemo } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Checkbox } from "@/components/ui/checkbox"
import { Plus, X, Trash2 } from "lucide-react"
import type { SchemaTable, TableAttribute } from "@/lib/supabase"

interface TableCardProps {
  table: SchemaTable
  attributes: TableAttribute[]
  allTables: SchemaTable[]
  allAttributes: TableAttribute[]
  onUpdatePosition: (tableId: string, x: number, y: number) => void
  onUpdateName: (tableId: string, name: string) => void
  onDelete: (tableId: string) => void
  onAddAttribute: (tableId: string) => void
  onUpdateAttribute: (attributeId: string, updates: Partial<TableAttribute>) => void
  onDeleteAttribute: (attributeId: string) => void
}

export function TableCard({
  table,
  attributes,
  allTables,
  allAttributes,
  onUpdatePosition,
  onUpdateName,
  onDelete,
  onAddAttribute,
  onUpdateAttribute,
  onDeleteAttribute,
}: TableCardProps) {
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })
  const [position, setPosition] = useState({ x: table.position_x, y: table.position_y })
  const [isEditingName, setIsEditingName] = useState(false)
  const [tableName, setTableName] = useState(table.name)
  const [tableWidth, setTableWidth] = useState(350) // Ancho inicial aumentado

  // Estados locales para inputs de atributos para mejor performance
  const [localAttributeNames, setLocalAttributeNames] = useState<Record<string, string>>({})
  const [localAttributeTypes, setLocalAttributeTypes] = useState<Record<string, string>>({})

  const cardRef = useRef<HTMLDivElement>(null)
  const animationFrameRef = useRef<number>()
  const updateTimeoutRef = useRef<Record<string, NodeJS.Timeout>>({})
  const resizeObserverRef = useRef<ResizeObserver>()

  // Inicializar nombres locales cuando cambien los atributos
  useEffect(() => {
    const newLocalNames: Record<string, string> = {}
    const newLocalTypes: Record<string, string> = {}
    attributes.forEach((attr) => {
      newLocalNames[attr.id] = attr.name
      newLocalTypes[attr.id] = attr.data_type
    })
    setLocalAttributeNames(newLocalNames)
    setLocalAttributeTypes(newLocalTypes)
  }, [attributes])

  // Calcular ancho dinámico basado en el contenido
  const calculateDynamicWidth = useCallback(() => {
    if (!cardRef.current) return

    const minWidth = 350 // Aumentado para acomodar mejor el contenido
    const maxWidth = 700 // Aumentado para permitir tablas más grandes
    const padding = 40 // Padding interno de la tabla

    // Medir el ancho del título de la tabla
    const titleWidth = table.name.length * 12 + 100 // Aproximación + espacio para botones

    // Medir el ancho necesario para cada atributo
    let maxAttributeWidth = 0

    attributes.forEach((attr) => {
      const attributeName = localAttributeNames[attr.id] || attr.name
      const attributeType = localAttributeTypes[attr.id] || attr.data_type

      // Calcular ancho aproximado de cada componente con más espacio
      const nameWidth = Math.max(attributeName.length * 9, 100) // Aumentado mínimo y factor
      const typeWidth = Math.max(attributeType.length * 9, 120) // Aumentado para tipos largos como DOUBLE PRECISION
      const checkboxesWidth = 90 // Ancho de PK/FK checkboxes con labels
      const handlesWidth = attr.is_primary_key || attr.is_foreign_key ? 40 : 0
      const selectWidth = attr.is_foreign_key ? 150 : 0 // Más ancho para Select de FK target
      const deleteWidth = 40 // Botón de eliminar

      const totalAttributeWidth =
        nameWidth + typeWidth + checkboxesWidth + handlesWidth + selectWidth + deleteWidth + 30 // +30 para espaciado

      maxAttributeWidth = Math.max(maxAttributeWidth, totalAttributeWidth)
    })

    // El ancho final es el mayor entre título y atributos, sin límite máximo restrictivo
    const calculatedWidth = Math.max(titleWidth, maxAttributeWidth + padding, minWidth)
    
    // Solo aplicar el máximo si es realmente necesario
    const finalWidth = Math.min(calculatedWidth, maxWidth)

    setTableWidth(finalWidth)
  }, [table.name, attributes, localAttributeNames, localAttributeTypes])

  // Observar cambios en el contenido para recalcular el ancho
  useEffect(() => {
    calculateDynamicWidth()
  }, [calculateDynamicWidth])

  // ResizeObserver para detectar cambios en el contenido
  useEffect(() => {
    if (!cardRef.current) return

    resizeObserverRef.current = new ResizeObserver(() => {
      calculateDynamicWidth()
    })

    resizeObserverRef.current.observe(cardRef.current)

    return () => {
      if (resizeObserverRef.current) {
        resizeObserverRef.current.disconnect()
      }
    }
  }, [calculateDynamicWidth])

  const updatePosition = useCallback(
    (newX: number, newY: number) => {
      setPosition({ x: newX, y: newY })

      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }

      animationFrameRef.current = requestAnimationFrame(() => {
        const event = new CustomEvent("tablePositionChange", {
          detail: { tableId: table.id, x: newX, y: newY },
        })
        document.dispatchEvent(event)
      })
    },
    [table.id],
  )

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest(".no-drag")) return

    setIsDragging(true)
    setDragStart({
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    })
  }

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      if (!isDragging) return

      const newX = e.clientX - dragStart.x
      const newY = e.clientY - dragStart.y

      updatePosition(newX, newY)
    },
    [isDragging, dragStart, updatePosition],
  )

  const handleMouseUp = useCallback(() => {
    if (isDragging) {
      setIsDragging(false)
      onUpdatePosition(table.id, position.x, position.y)
    }
  }, [isDragging, table.id, position, onUpdatePosition])

  useEffect(() => {
    if (isDragging) {
      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)
      return () => {
        document.removeEventListener("mousemove", handleMouseMove)
        document.removeEventListener("mouseup", handleMouseUp)
      }
    }
  }, [isDragging, handleMouseMove, handleMouseUp])

  useEffect(() => {
    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current)
      }
      Object.values(updateTimeoutRef.current).forEach(clearTimeout)
    }
  }, [])

  const handleNameSave = () => {
    if (tableName.trim() && tableName !== table.name) {
      onUpdateName(table.id, tableName.trim())
    }
    setIsEditingName(false)
  }

  const handleNameKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      handleNameSave()
    } else if (e.key === "Escape") {
      setTableName(table.name)
      setIsEditingName(false)
    }
  }

  const handleAttributeNameChange = useCallback(
    (attributeId: string, newName: string) => {
      setLocalAttributeNames((prev) => ({
        ...prev,
        [attributeId]: newName,
      }))

      if (updateTimeoutRef.current[attributeId]) {
        clearTimeout(updateTimeoutRef.current[attributeId])
      }

      updateTimeoutRef.current[attributeId] = setTimeout(() => {
        onUpdateAttribute(attributeId, { name: newName })
        delete updateTimeoutRef.current[attributeId]
      }, 300)
    },
    [onUpdateAttribute],
  )

  const handleAttributeTypeChange = useCallback(
    (attributeId: string, newType: string) => {
      setLocalAttributeTypes((prev) => ({
        ...prev,
        [attributeId]: newType,
      }))

      if (updateTimeoutRef.current[`type_${attributeId}`]) {
        clearTimeout(updateTimeoutRef.current[`type_${attributeId}`])
      }

      updateTimeoutRef.current[`type_${attributeId}`] = setTimeout(() => {
        onUpdateAttribute(attributeId, { data_type: newType })
        delete updateTimeoutRef.current[`type_${attributeId}`]
      }, 300)
    },
    [onUpdateAttribute],
  )

  const fkTargets = useMemo(() => {
    const targets: { value: string; label: string; pkName: string }[] = []

    allTables.forEach((targetTable) => {
      if (targetTable.id !== table.id) {
        const pkAttributes = allAttributes.filter((attr) => attr.table_id === targetTable.id && attr.is_primary_key)

        pkAttributes.forEach((pkAttr) => {
          targets.push({
            value: pkAttr.id,
            label: `${targetTable.name}.${pkAttr.name}`,
            pkName: pkAttr.name,
          })
        })
      }
    })

    return targets
  }, [allTables, allAttributes, table.id])

  const handleFKChange = useCallback(
    (attributeId: string, isForeignKey: boolean, targetId?: string) => {
      if (isForeignKey && targetId) {
        const targetAttr = allAttributes.find((attr) => attr.id === targetId)
        if (targetAttr) {
          onUpdateAttribute(attributeId, {
            is_foreign_key: true,
            foreign_key_target: targetId,
            name: targetAttr.name,
          })
          setLocalAttributeNames((prev) => ({
            ...prev,
            [attributeId]: targetAttr.name,
          }))
        }
      } else {
        onUpdateAttribute(attributeId, {
          is_foreign_key: false,
          foreign_key_target: null,
        })
      }
    },
    [allAttributes, onUpdateAttribute],
  )

  return (
    <div
      ref={cardRef}
      className="table-card"
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${tableWidth}px`,
        cursor: isDragging ? "grabbing" : "grab",
      }}
      onMouseDown={handleMouseDown}
      data-table-id={table.id}
    >
      <div className="table-header">
        {isEditingName ? (
          <Input
            value={tableName}
            onChange={(e) => setTableName(e.target.value)}
            onBlur={handleNameSave}
            onKeyDown={handleNameKeyDown}
            className="no-drag text-white bg-transparent border-white/30 text-sm font-semibold flex-1"
            autoFocus
          />
        ) : (
          <span
            className="table-name cursor-pointer flex-1 truncate"
            onClick={() => setIsEditingName(true)}
            title={table.name}
          >
            {table.name}
          </span>
        )}
        <div className="flex space-x-2 ml-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onAddAttribute(table.id)}
            className="no-drag text-white opacity-80 hover:opacity-100 p-1"
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onDelete(table.id)}
            className="no-drag text-white opacity-80 hover:opacity-100 p-1"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div className="table-content">
        {attributes.map((attribute) => (
          <div key={attribute.id} className="attribute-row" data-attribute-id={attribute.id}>
            <div className="attribute-content">
              <Input
                value={localAttributeNames[attribute.id] || attribute.name}
                onChange={(e) => handleAttributeNameChange(attribute.id, e.target.value)}
                className="no-drag attribute-name-input text-sm border-0 focus:ring-0 px-2 py-1 bg-transparent"
                placeholder="Column name"
              />
              <Input
                value={localAttributeTypes[attribute.id] || attribute.data_type}
                onChange={(e) => handleAttributeTypeChange(attribute.id, e.target.value.toUpperCase())}
                className="no-drag attribute-type-input text-xs border-0 focus:ring-0 px-2 py-1 bg-transparent"
                placeholder="Type"
                list={`data-types-${attribute.id}`}
              />
              <datalist id={`data-types-${attribute.id}`}>
                <option value="INTEGER" />
                <option value="SERIAL" />
                <option value="BIGINT" />
                <option value="SMALLINT" />
                <option value="VARCHAR(50)" />
                <option value="VARCHAR(100)" />
                <option value="VARCHAR(255)" />
                <option value="VARCHAR(500)" />
                <option value="CHAR(10)" />
                <option value="TEXT" />
                <option value="DECIMAL(10,2)" />
                <option value="DECIMAL(15,2)" />
                <option value="REAL" />
                <option value="DOUBLE PRECISION" />
                <option value="DATE" />
                <option value="TIMESTAMP" />
                <option value="TIME" />
                <option value="BOOLEAN" />
                <option value="BYTEA" />
                <option value="JSONB" />
              </datalist>
              <div className="attribute-controls">
                <div className="checkbox-group">
                  <Checkbox
                    checked={attribute.is_primary_key}
                    onCheckedChange={(checked) => onUpdateAttribute(attribute.id, { is_primary_key: !!checked })}
                    className="h-4 w-4"
                  />
                  <span className="checkbox-label">PK</span>
                  {attribute.is_primary_key && (
                    <div className="handle-pk" data-attribute-id={attribute.id} data-table-id={table.id} />
                  )}
                </div>
                <div className="checkbox-group">
                  <Checkbox
                    checked={attribute.is_foreign_key}
                    onCheckedChange={(checked) => {
                      if (checked) {
                        onUpdateAttribute(attribute.id, { is_foreign_key: true })
                      } else {
                        handleFKChange(attribute.id, false)
                      }
                    }}
                    className="h-4 w-4"
                  />
                  <span className="checkbox-label">FK</span>
                  {attribute.is_foreign_key && (
                    <div className="handle-fk" data-attribute-id={attribute.id} data-table-id={table.id} />
                  )}
                </div>
                {attribute.is_foreign_key && (
                  <Select
                    value={attribute.foreign_key_target || ""}
                    onValueChange={(value) => handleFKChange(attribute.id, true, value)}
                  >
                    <SelectTrigger className="no-drag fk-select text-xs border border-gray-300">
                      <SelectValue placeholder="Select target" />
                    </SelectTrigger>
                    <SelectContent>
                      {fkTargets.map((target) => (
                        <SelectItem key={target.value} value={target.value}>
                          {target.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onDeleteAttribute(attribute.id)}
                  className="delete-btn text-gray-400 hover:text-red-500 p-1"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
