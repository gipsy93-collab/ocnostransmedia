import type { MindMapNode, MindMapEdge, Narrative, MapaBlock } from '../types/narrative';

export type CanonicalPhaseId =
  | 'marco_teorico'
  | 'objetivo'
  | 'metodo'
  | 'resultados'
  | 'discusion'
  | 'conclusiones'
  | 'limitaciones';

export interface PhaseMeta {
  id: CanonicalPhaseId;
  label: string;
  shortLabel: string;
  order: number;
  color: string;
  bgLight: string;
  bgDark: string;
  borderLight: string;
  borderDark: string;
  textLight: string;
  textDark: string;
  description: string;
}

export const PHASE_META: Record<CanonicalPhaseId, PhaseMeta> = {
  marco_teorico: {
    id: 'marco_teorico',
    label: 'Marco teórico',
    shortLabel: 'Marco',
    order: 0,
    color: '#2a5a75',
    bgLight: '#eef5f8',
    bgDark: '#132635',
    borderLight: '#b9d3e0',
    borderDark: '#264963',
    textLight: '#1c4257',
    textDark: '#7dd3fc',
    description: 'Antecedentes, problema y fundamentos conceptuales del estudio',
  },
  objetivo: {
    id: 'objetivo',
    label: 'Objetivo',
    shortLabel: 'Objetivo',
    order: 1,
    color: '#d97706',
    bgLight: '#fef8eb',
    bgDark: '#2a1f0f',
    borderLight: '#f5d28c',
    borderDark: '#6b4715',
    textLight: '#92400e',
    textDark: '#fcd34d',
    description: 'Propósito central, preguntas e hipótesis de investigación',
  },
  metodo: {
    id: 'metodo',
    label: 'Método',
    shortLabel: 'Método',
    order: 2,
    color: '#007782',
    bgLight: '#eaf7f8',
    bgDark: '#0f282c',
    borderLight: '#9bd8de',
    borderDark: '#1c5259',
    textLight: '#005b63',
    textDark: '#5eead4',
    description: 'Diseño, muestra, corpus, instrumentos y análisis',
  },
  resultados: {
    id: 'resultados',
    label: 'Resultados',
    shortLabel: 'Resultados',
    order: 3,
    color: '#2e8540',
    bgLight: '#edf8ef',
    bgDark: '#102917',
    borderLight: '#a6d9b0',
    borderDark: '#225930',
    textLight: '#1d612b',
    textDark: '#86efac',
    description: 'Hallazgos empíricos, patrones y evidencia obtenida',
  },
  discusion: {
    id: 'discusion',
    label: 'Discusión',
    shortLabel: 'Discusión',
    order: 4,
    color: '#7c5cbf',
    bgLight: '#f4f0fb',
    bgDark: '#1e1633',
    borderLight: '#cbbbe9',
    borderDark: '#4a3578',
    textLight: '#563996',
    textDark: '#c4b5fd',
    description: 'Interpretación y diálogo con la literatura previa',
  },
  conclusiones: {
    id: 'conclusiones',
    label: 'Conclusiones',
    shortLabel: 'Conclusiones',
    order: 5,
    color: '#018a91',
    bgLight: '#e9f8f9',
    bgDark: '#0d2629',
    borderLight: '#95dde0',
    borderDark: '#185459',
    textLight: '#006166',
    textDark: '#67e8f9',
    description: 'Síntesis final, aportes e implicaciones educativas',
  },
  limitaciones: {
    id: 'limitaciones',
    label: 'Limitaciones',
    shortLabel: 'Limitaciones',
    order: 6,
    color: '#d9534f',
    bgLight: '#fdf1f1',
    bgDark: '#2b1517',
    borderLight: '#f2b8b6',
    borderDark: '#6e282b',
    textLight: '#9e2623',
    textDark: '#fda4af',
    description: 'Alcances metodológicos y líneas futuras de investigación',
  },
};

export const ORDERED_PHASES: CanonicalPhaseId[] = [
  'marco_teorico',
  'objetivo',
  'metodo',
  'resultados',
  'discusion',
  'conclusiones',
  'limitaciones',
];

/**
 * Normaliza cualquier etiqueta `role` proveniente de los 322 artículos
 * hacia una de las 7 fases científicas IMRyD canónicas.
 */
export function normalizePhase(role?: string, index = 0, total = 1): CanonicalPhaseId {
  const raw = (role || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (raw.includes('limitacion') || raw.includes('prospectiva') || raw.includes('alcance')) {
    return 'limitaciones';
  }
  if (raw.includes('conclusion') || raw.includes('implicacion') || raw.includes('aporte')) {
    return 'conclusiones';
  }
  if (raw.includes('discusion') || raw.includes('debate') || raw.includes('convergencia')) {
    return 'discusion';
  }
  if (raw.includes('resultado') || raw.includes('hallazgo') || raw.includes('evidencia')) {
    return 'resultados';
  }
  if (
    raw.includes('metodo') ||
    raw.includes('muestra') ||
    raw.includes('corpus') ||
    raw.includes('instrumento') ||
    raw.includes('diseno')
  ) {
    return 'metodo';
  }
  if (raw.includes('objetivo') || raw.includes('pregunta') || raw.includes('hipotesis')) {
    return 'objetivo';
  }
  if (
    raw.includes('marco') ||
    raw.includes('introduccion') ||
    raw.includes('teoric') ||
    raw.includes('antecedente') ||
    raw.includes('educacion') ||
    raw.includes('componente')
  ) {
    return 'marco_teorico';
  }

  // Fallback proporcional solo si no existe role
  const ratio = total > 1 ? index / (total - 1) : 0;
  if (ratio < 0.22) return 'marco_teorico';
  if (ratio < 0.34) return 'objetivo';
  if (ratio < 0.55) return 'metodo';
  if (ratio < 0.78) return 'resultados';
  if (ratio < 0.88) return 'discusion';
  return 'conclusiones';
}

export interface ExtractedMetric {
  raw: string;
  kind: 'percent' | 'stat' | 'sample';
  numericValue?: number;
}

/**
 * Extrae únicamente métricas reales presentes en la descripción del nodo
 * (porcentajes, p-valores, chi-cuadrado, alpha, tamaños muestrales).
 */
export function extractNodeMetrics(text?: string): ExtractedMetric[] {
  if (!text) return [];
  const metrics: ExtractedMetric[] = [];
  const seen = new Set<string>();

  const add = (raw: string, kind: ExtractedMetric['kind'], numericValue?: number) => {
    const clean = raw.trim();
    if (!clean || seen.has(clean.toLowerCase())) return;
    seen.add(clean.toLowerCase());
    metrics.push({ raw: clean, kind, numericValue });
  };

  // Porcentajes (ej. 37,5%, 49.4 %, 13,1%)
  const pctRe = /(\d{1,3}(?:[.,]\d{1,2})?)\s*%/g;
  let m: RegExpExecArray | null;
  while ((m = pctRe.exec(text)) !== null) {
    const val = parseFloat(m[1].replace(',', '.'));
    if (!Number.isNaN(val) && val <= 100) {
      add(`${m[1]}%`, 'percent', val);
    }
  }

  // Estadísticos (p < .05, p=.001, alpha .92, χ²(4)=18,38, r = .65, N = 160)
  const statPatterns = [
    /(?:p\s*[<≤=]\s*0?[.,]\d+)/gi,
    /(?:χ²(?:\(\d+\))?\s*=\s*\d+(?:[.,]\d+)?)/gi,
    /(?:(?:alpha|α)\s*(?:de\s+Cronbach\s*)?[=:]?\s*0?[.,]\d+)/gi,
    /(?:\b[nN]\s*=\s*\d[\d.,]*)/g,
  ];
  for (const re of statPatterns) {
    while ((m = re.exec(text)) !== null) {
      add(m[0].replace(/\s+/g, ' '), 'stat');
    }
  }

  // Tamaños muestrales explícitos (ej. "160 estudiantes", "6 centros", "24 álbumes")
  const sampleRe = /\b(\d{1,4})\s+(estudiantes|escolares|alumnos|alumnas|docentes|profesores|centros|colegios|libros|álbumes|textos|participantes|niños|niñas|jóvenes|lectores|obras|vídeos|videos|artículos)\b/gi;
  while ((m = sampleRe.exec(text)) !== null) {
    add(`${m[1]} ${m[2].toLowerCase()}`, 'sample', parseInt(m[1], 10));
  }

  return metrics.slice(0, 6);
}

/**
 * Extrae citas bibliográficas reales autor-año presentes en la descripción del nodo.
 */
export function extractNodeCitations(text?: string): string[] {
  if (!text) return [];
  const citations: string[] = [];
  const seen = new Set<string>();
  const re = /\(([A-ZÁÉÍÓÚÑ][A-Za-zÁÉÍÓÚÑáéíóúñ\-]+(?:\s+(?:y|&|et\s+al\.?)\s+[A-ZÁÉÍÓÚÑa-z][A-Za-zÁÉÍÓÚÑáéíóúñ.\-]*)?,\s*\d{4}[a-z]?(?:;\s*[^)]{3,80})?)\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const parts = m[1].split(';').map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      if (!seen.has(part)) {
        seen.add(part);
        citations.push(part);
      }
    }
  }
  return citations.slice(0, 6);
}

export interface ArticleQuantitativeBar {
  label: string;
  value: number;
  displayValue: string;
  source: string;
}

/**
 * Extrae barras cuantitativas reales (porcentajes 0-100%) desde los hallazgos
 * y nodos de resultados del artículo para graficar evidencia empírica auténtica.
 */
export function extractArticlePercentageBars(
  nodos: MindMapNode[],
  narrative?: Narrative | null
): ArticleQuantitativeBar[] {
  const bars: ArticleQuantitativeBar[] = [];
  const seenLabels = new Set<string>();

  const tryPush = (label: string, text: string, source: string) => {
    const match = text.match(/(\d{1,3}(?:[.,]\d{1,2})?)\s*%/);
    if (!match) return;
    const val = parseFloat(match[1].replace(',', '.'));
    if (Number.isNaN(val) || val <= 0 || val > 100) return;
    const cleanLabel = label.replace(/^\d+\.\s*/, '').trim();
    const key = cleanLabel.toLowerCase();
    if (seenLabels.has(key)) return;
    seenLabels.add(key);
    bars.push({
      label: cleanLabel.length > 48 ? cleanLabel.slice(0, 46).trimEnd() + '…' : cleanLabel,
      value: val,
      displayValue: `${match[1]}%`,
      source,
    });
  };

  // 1. Primero desde blocks.revelacion.hallazgos (alta fidelidad)
  const hallazgos = narrative?.blocks?.revelacion?.hallazgos || [];
  for (const h of hallazgos) {
    tryPush(h.label, `${h.label} ${h.value}`, 'Hallazgos');
  }

  // 2. Complementar con nodos de Resultados o Método si aún hay pocos
  if (bars.length < 2) {
    for (const n of nodos) {
      const phase = normalizePhase(n.role);
      if (phase === 'resultados' || phase === 'metodo') {
        tryPush(n.label, `${n.label} ${n.descripcion || ''}`, PHASE_META[phase].label);
      }
    }
  }

  return bars.slice(0, 6);
}

export interface SupportingEvidenceItem {
  section: string;
  title: string;
  text: string;
}

/**
 * Busca evidencia real en los bloques IMRyD del artículo que respalde
 * directamente el concepto seleccionado (sin inventar texto genérico).
 */
export function findSupportingEvidence(
  node: MindMapNode,
  phase: CanonicalPhaseId,
  narrative?: Narrative | null
): SupportingEvidenceItem[] {
  if (!narrative?.blocks) return [];
  const blocks = narrative.blocks;
  const results: SupportingEvidenceItem[] = [];

  const tokens = `${node.label} ${node.descripcion || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 4);
  const tokenSet = new Set(tokens);

  const scoreText = (str: string) => {
    const norm = str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let score = 0;
    tokenSet.forEach((t) => {
      if (norm.includes(t)) score += 1;
    });
    return score;
  };

  const candidates: Array<SupportingEvidenceItem & { score: number }> = [];

  // Según la fase, priorizar bloques correspondientes del artículo
  if (phase === 'marco_teorico' || phase === 'objetivo') {
    if (blocks.conflicto?.problema) {
      candidates.push({
        section: 'Problema del estudio',
        title: 'Planteamiento central',
        text: blocks.conflicto.problema,
        score: scoreText(blocks.conflicto.problema) + 2,
      });
    }
    for (const g of blocks.conflicto?.glossary || []) {
      const s = scoreText(`${g.term} ${g.definition}`);
      if (s >= 1) {
        candidates.push({
          section: 'Glosario del artículo',
          title: g.term,
          text: g.definition,
          score: s + 3,
        });
      }
    }
    if (blocks.apertura?.contexto) {
      candidates.push({
        section: 'Contexto',
        title: 'Apertura del estudio',
        text: blocks.apertura.contexto,
        score: scoreText(blocks.apertura.contexto),
      });
    }
  }

  if (phase === 'metodo') {
    for (const d of blocks.viaje?.detalles || []) {
      candidates.push({
        section: 'Diseño metodológico',
        title: d.label,
        text: d.value,
        score: scoreText(`${d.label} ${d.value}`) + 2,
      });
    }
  }

  if (phase === 'resultados') {
    for (const h of blocks.revelacion?.hallazgos || []) {
      candidates.push({
        section: 'Hallazgo empírico',
        title: h.label,
        text: h.value,
        score: scoreText(`${h.label} ${h.value}`) + 3,
      });
    }
    for (const dp of blocks.revelacion?.dataPoints || []) {
      candidates.push({
        section: 'Dato clave',
        title: 'Evidencia cuantitativa/cualitativa',
        text: dp,
        score: scoreText(dp) + 2,
      });
    }
  }

  if (phase === 'discusion') {
    for (const d of blocks.marco?.detalles || []) {
      candidates.push({
        section: 'Discusión del estudio',
        title: d.label,
        text: d.value,
        score: scoreText(`${d.label} ${d.value}`) + 2,
      });
    }
  }

  if (phase === 'conclusiones') {
    if (blocks.nucleo?.conclusion) {
      candidates.push({
        section: 'Conclusión del artículo',
        title: blocks.nucleo.pregunta || 'Síntesis final',
        text: blocks.nucleo.conclusion,
        score: scoreText(blocks.nucleo.conclusion) + 4,
      });
    }
  }

  if (phase === 'limitaciones') {
    for (const lim of blocks.viaje?.limitaciones || []) {
      candidates.push({
        section: 'Limitación declarada',
        title: 'Alcance del estudio',
        text: lim,
        score: scoreText(lim) + 4,
      });
    }
  }

  // También revisar dataPoints de conflicto como respaldo transversal
  for (const dp of blocks.conflicto?.dataPoints || []) {
    const s = scoreText(dp);
    if (s >= 2) {
      candidates.push({
        section: 'Evidencia del estudio',
        title: 'Punto de datos',
        text: dp,
        score: s,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const seenText = new Set<string>();
  for (const c of candidates) {
    if (results.length >= 2) break;
    const key = c.text.slice(0, 60);
    if (seenText.has(key)) continue;
    seenText.add(key);
    results.push({ section: c.section, title: c.title, text: c.text });
  }

  return results;
}

/**
 * Construye un mapa conceptual 100% fiel a partir de los bloques IMRyD del artículo
 * para aquellos artículos del catálogo que aún no tienen un bloque `mapa` predefinido.
 */
export function getOrBuildFaithfulMapa(narrative?: Narrative | null): MapaBlock | null {
  if (!narrative) return null;
  const existing = narrative.mapa || narrative.blocks?.mapa;
  if (existing && Array.isArray(existing.nodos) && existing.nodos.length > 0) {
    return existing;
  }

  const blocks = narrative.blocks;
  if (!blocks) return null;

  const nodos: MindMapNode[] = [];
  const aristas: MindMapEdge[] = [];
  let seq = 1;
  const pushNode = (label: string, role: string, descripcion: string, color: string): string => {
    const id = String(seq++);
    nodos.push({
      id,
      label: label.length > 54 ? label.slice(0, 52).trimEnd() + '…' : label,
      role,
      descripcion,
      color,
    });
    return id;
  };

  // 1. Marco teórico / Problema
  const marcoIds: string[] = [];
  if (blocks.conflicto?.problema) {
    marcoIds.push(
      pushNode(
        'Problema de investigación',
        'Marco teórico',
        blocks.conflicto.problema,
        PHASE_META.marco_teorico.color
      )
    );
  }
  for (const g of (blocks.conflicto?.glossary || []).slice(0, 2)) {
    marcoIds.push(pushNode(g.term, 'Marco teórico', g.definition, PHASE_META.marco_teorico.color));
  }

  // 2. Objetivo / Pregunta central
  const objText = blocks.nucleo?.pregunta || blocks.apertura?.gancho || blocks.apertura?.contexto;
  const objId = objText
    ? pushNode('Pregunta y objetivo central', 'Objetivo', objText, PHASE_META.objetivo.color)
    : null;
  if (objId) {
    marcoIds.forEach((mId) => aristas.push({ from: mId, to: objId, label: 'fundamenta el' }));
  }

  // 3. Método
  const metodoIds: string[] = [];
  for (const d of (blocks.viaje?.detalles || []).slice(0, 3)) {
    const id = pushNode(d.label, 'Método', d.value, PHASE_META.metodo.color);
    metodoIds.push(id);
    if (objId) aristas.push({ from: objId, to: id, label: 'se aborda mediante' });
  }

  // 4. Resultados
  const resIds: string[] = [];
  for (const h of (blocks.revelacion?.hallazgos || []).slice(0, 4)) {
    const id = pushNode(h.label.replace(/^\d+\.\s*/, ''), 'Resultados', h.value, PHASE_META.resultados.color);
    resIds.push(id);
    if (metodoIds[0]) aristas.push({ from: metodoIds[0], to: id, label: 'evidencia' });
  }

  // 5. Discusión
  const discIds: string[] = [];
  for (const d of (blocks.marco?.detalles || []).slice(0, 2)) {
    const id = pushNode(d.label, 'Discusión', d.value, PHASE_META.discusion.color);
    discIds.push(id);
    if (resIds[0]) aristas.push({ from: resIds[0], to: id, label: 'se interpreta en' });
  }

  // 6. Conclusiones
  const concId = blocks.nucleo?.conclusion
    ? pushNode('Conclusión principal', 'Conclusiones', blocks.nucleo.conclusion, PHASE_META.conclusiones.color)
    : null;
  if (concId) {
    (discIds.length ? discIds : resIds.slice(0, 2)).forEach((srcId) =>
      aristas.push({ from: srcId, to: concId, label: 'consolida la' })
    );
  }

  // 7. Limitaciones
  if (blocks.viaje?.limitaciones && blocks.viaje.limitaciones.length > 0) {
    const limId = pushNode(
      'Limitaciones metodológicas',
      'Limitaciones',
      blocks.viaje.limitaciones.join(' '),
      PHASE_META.limitaciones.color
    );
    if (metodoIds[0]) aristas.push({ from: limId, to: metodoIds[0], label: 'acota el alcance de' });
  }

  if (nodos.length < 3) return null;

  return {
    titulo: `Mapa conceptual: ${narrative.metadata.title}`,
    descripcion: `Estructura epistémica IMRyD generada directamente a partir de los bloques verificados del artículo (${narrative.metadata.journal}, ${narrative.metadata.year}).`,
    nodos,
    aristas,
  };
}
