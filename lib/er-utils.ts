import { SchemaTable, TableAttribute } from "@/lib/supabase"

/**
 * Utilities for ER Diagram format conversions and operations
 */

export interface ERDiagramData {
  tables: Array<{
    id: string
    name: string
    position_x: number
    position_y: number
    columns: Array<{
      id: string
      name: string
      data_type: string
      is_primary_key: boolean
      is_foreign_key: boolean
      foreign_key_target?: string
    }>
  }>
  relationships: Array<{
    source: string
    target: string
  }>
}

/**
 * Generate ER diagram data from tables and attributes
 */
export function generateERDiagramData(
  tables: SchemaTable[],
  attributes: TableAttribute[]
): ERDiagramData {
  return {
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
}

/**
 * Generate Mermaid ER diagram syntax for visualization
 */
export function generateMermaidERDiagram(data: ERDiagramData): string {
  let mermaid = "erDiagram\n"

  // Add entity definitions with attributes
  data.tables.forEach((table) => {
    mermaid += `  ${table.name} {\n`
    table.columns.forEach((col) => {
      const keyMarker = col.is_primary_key ? " PK" : col.is_foreign_key ? " FK" : ""
      mermaid += `    ${col.data_type} ${col.name}${keyMarker}\n`
    })
    mermaid += `  }\n`
  })

  // Add relationships
  const addedRelationships = new Set<string>()
  data.relationships.forEach((rel) => {
    const relKey = `${rel.source}_${rel.target}`
    if (!addedRelationships.has(relKey)) {
      mermaid += `  ${rel.source} ||--o{ ${rel.target} : "references"\n`
      addedRelationships.add(relKey)
    }
  })

  return mermaid
}

/**
 * Export ER diagram as PlantUML format
 */
export function generatePlantUMLERDiagram(data: ERDiagramData): string {
  let puml = "@startuml\n"
  puml += "!define ENTITY entity\n"
  puml += "\n"

  // Add entities
  data.tables.forEach((table) => {
    puml += `entity ${table.name} as ${table.name} {\n`
    table.columns.forEach((col) => {
      let line = `  * ${col.name}`
      if (col.is_primary_key) line += " <<PK>>"
      if (col.is_foreign_key) line += " <<FK>>"
      line += `\n`
      puml += line
    })
    puml += `}\n\n`
  })

  // Add relationships
  const addedRelationships = new Set<string>()
  data.relationships.forEach((rel) => {
    const [sourceEntity, sourceCol] = rel.source.split(".")
    const [targetEntity, targetCol] = rel.target.split(".")

    if (sourceEntity && targetEntity) {
      const relKey = `${sourceEntity}_${targetEntity}`
      if (!addedRelationships.has(relKey)) {
        puml += `${sourceEntity} ||--o{ ${targetEntity} : "has"\n`
        addedRelationships.add(relKey)
      }
    }
  })

  puml += "@enduml\n"
  return puml
}

/**
 * Generate description of relationships in natural language
 */
export function generateRelationshipDescription(data: ERDiagramData): string {
  let description = "Relaciones en el modelo:\n\n"

  const addedRelationships = new Set<string>()
  data.relationships.forEach((rel) => {
    const relKey = `${rel.source}_${rel.target}`
    if (!addedRelationships.has(relKey)) {
      const [sourceTable] = rel.source.split(".")
      const [targetTable] = rel.target.split(".")

      if (sourceTable && targetTable) {
        description += `- ${sourceTable} tiene una relación uno-a-muchos con ${targetTable}\n`
        description += `  (${rel.source} referencia a ${rel.target})\n\n`
        addedRelationships.add(relKey)
      }
    }
  })

  return description
}

/**
 * Get statistics about the ER diagram
 */
export function getERDiagramStats(data: ERDiagramData) {
  const totalColumns = data.tables.reduce((sum, t) => sum + t.columns.length, 0)
  const totalPKs = data.tables.reduce((sum, t) => sum + t.columns.filter((c) => c.is_primary_key).length, 0)
  const totalFKs = data.tables.reduce((sum, t) => sum + t.columns.filter((c) => c.is_foreign_key).length, 0)

  return {
    totalTables: data.tables.length,
    totalColumns,
    totalPKs,
    totalFKs,
    totalRelationships: data.relationships.length,
    avgColumnsPerTable: Math.round(totalColumns / data.tables.length),
  }
}
