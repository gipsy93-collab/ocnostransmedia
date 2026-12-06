import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import confetti from 'canvas-confetti';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  X,
  ArrowRight,
  Maximize2,
  Minimize2,
  Sparkles,
  BookOpen,
  Search,
  Focus,
  Network,
  Compass,
  ArrowUpRight,
  ArrowDownLeft,
  Share2,
  Check,
  FileText,
  ExternalLink,
  Award,
  Play,
  PanelRightClose,
  PanelRightOpen,
  BarChart3,
  Layers,
  Quote,
  FlaskConical,
  CheckCircle2,
  AlertTriangle,
  Target,
  MessageSquare,
  Filter,
  GitBranch,
  Scan,
} from 'lucide-react';
import type { MindMapNode, MindMapEdge, Narrative } from '../types/narrative';
import {
  PHASE_META,
  ORDERED_PHASES,
  normalizePhase,
  extractNodeMetrics,
  extractNodeCitations,
  extractArticlePercentageBars,
  findSupportingEvidence,
  type CanonicalPhaseId,
  type ExtractedMetric,
} from '../utils/mindMapBuilder';

interface MindMapViewerProps {
  titulo: string;
  descripcion: string;
  nodos: MindMapNode[];
  aristas: MindMapEdge[];
  contextData?: {
    glossary?: Array<{ term: string; definition: string }>;
    authors?: string;
    metadata?: Narrative['metadata'];
    narrative?: Narrative;
  };
}

interface EnrichedNode extends MindMapNode {
  cx: number;
  cy: number;
  width: number;
  height: number;
  degree: number;
  inDegree: number;
  outDegree: number;
  lines: string[];
  fontSize: number;
  lineHeight: number;
  phase: CanonicalPhaseId;
  phaseColor: string;
  metrics: ExtractedMetric[];
  citations: string[];
}

interface SwimlaneColumn {
  phase: CanonicalPhaseId;
  x: number;
  y: number;
  width: number;
  count: number;
}

type LayoutMode = 'flow' | 'network' | 'analytics';

function estimateTextWidth(text: string, fontSize: number): number {
  return text.length * fontSize * 0.56;
}

function wrapLabel(label: string, maxChars: number, maxLines = 3): string[] {
  const words = label.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + ' ' + word).length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length > maxLines) {
    const head = lines.slice(0, maxLines - 1);
    let tail = lines.slice(maxLines - 1).join(' ');
    if (tail.length > maxChars - 1) tail = tail.slice(0, maxChars - 2).trimEnd() + '…';
    return [...head, tail];
  }
  return lines;
}

function getPhaseIcon(phase: CanonicalPhaseId, size = 13) {
  switch (phase) {
    case 'marco_teorico':
      return <BookOpen size={size} />;
    case 'objetivo':
      return <Target size={size} />;
    case 'metodo':
      return <FlaskConical size={size} />;
    case 'resultados':
      return <BarChart3 size={size} />;
    case 'discusion':
      return <MessageSquare size={size} />;
    case 'conclusiones':
      return <CheckCircle2 size={size} />;
    case 'limitaciones':
      return <AlertTriangle size={size} />;
  }
}

function enrichBaseNodes(nodes: MindMapNode[], edges: MindMapEdge[]): EnrichedNode[] {
  const inMap = new Map<string, number>();
  const outMap = new Map<string, number>();
  nodes.forEach((n) => {
    inMap.set(n.id, 0);
    outMap.set(n.id, 0);
  });
  edges.forEach((e) => {
    outMap.set(e.from, (outMap.get(e.from) || 0) + 1);
    inMap.set(e.to, (inMap.get(e.to) || 0) + 1);
  });

  return nodes.map((n, idx) => {
    const phase = normalizePhase(n.role, idx, nodes.length);
    const phaseMeta = PHASE_META[phase];
    const inDegree = inMap.get(n.id) || 0;
    const outDegree = outMap.get(n.id) || 0;
    const degree = inDegree + outDegree;
    const metrics = extractNodeMetrics(`${n.label} ${n.descripcion || ''}`);
    const citations = extractNodeCitations(n.descripcion);

    const width = 228;
    const innerW = width - 34;
    const maxChars = Math.max(16, Math.floor(innerW / (12.2 * 0.56)));
    const lines = wrapLabel(n.label, maxChars, 3);
    const longestLine = lines.reduce((a, b) => (b.length > a.length ? b : a), '');
    const fontSize = Math.max(
      11,
      Math.min(12.6, (innerW / estimateTextWidth(longestLine || 'a', 12.6)) * 12.6)
    );
    const lineHeight = fontSize * 1.28;
    const hasFooterChip = metrics.length > 0 || citations.length > 0;
    const height = Math.max(66, 46 + lines.length * lineHeight + (hasFooterChip ? 20 : 4));

    return {
      ...n,
      cx: 0,
      cy: 0,
      width,
      height,
      degree,
      inDegree,
      outDegree,
      lines,
      fontSize,
      lineHeight,
      phase,
      phaseColor: phaseMeta.color,
      metrics,
      citations,
    };
  });
}

/**
 * Layout 1: Flujo Epistémico IMRyD en columnas estructuradas (cero solapamientos).
 */
function computeFlowLayout(
  nodes: MindMapNode[],
  edges: MindMapEdge[]
): { nodes: EnrichedNode[]; columns: SwimlaneColumn[]; canvasW: number; canvasH: number } {
  const enriched = enrichBaseNodes(nodes, edges);
  if (enriched.length === 0) return { nodes: [], columns: [], canvasW: 1200, canvasH: 720 };

  const grouped = new Map<CanonicalPhaseId, EnrichedNode[]>();
  ORDERED_PHASES.forEach((p) => grouped.set(p, []));
  enriched.forEach((n) => grouped.get(n.phase)!.push(n));

  const activePhases = ORDERED_PHASES.filter((p) => (grouped.get(p)?.length || 0) > 0);
  const colWidth = 264;
  const colGap = 44;
  const padX = 48;
  const headerTop = 76;
  const rowGap = 28;

  const columns: SwimlaneColumn[] = [];
  let maxColBottom = 640;

  activePhases.forEach((phase, colIdx) => {
    const colNodes = grouped.get(phase)!;
    const colLeft = padX + colIdx * (colWidth + colGap);
    const colCenterX = colLeft + colWidth / 2;

    const totalStackH =
      colNodes.reduce((sum, n) => sum + n.height, 0) + Math.max(0, colNodes.length - 1) * rowGap;
    maxColBottom = Math.max(maxColBottom, headerTop + totalStackH + 64);

    columns.push({
      phase,
      x: colLeft,
      y: 0,
      width: colWidth,
      count: colNodes.length,
    });

    // Colocar temporalmente desde headerTop; centraremos verticalmente tras conocer maxColBottom
    let cursorY = headerTop;
    colNodes.forEach((n) => {
      n.cx = colCenterX;
      n.cy = cursorY + n.height / 2;
      cursorY += n.height + rowGap;
    });
  });

  // Centrado vertical equilibrado por columna dentro del alto útil
  const usableH = maxColBottom - headerTop - 40;
  activePhases.forEach((phase) => {
    const colNodes = grouped.get(phase)!;
    const totalStackH =
      colNodes.reduce((sum, n) => sum + n.height, 0) + Math.max(0, colNodes.length - 1) * rowGap;
    const offsetY = Math.max(0, (usableH - totalStackH) / 2);
    colNodes.forEach((n) => {
      n.cy += offsetY;
    });
  });

  const canvasW = Math.max(1200, padX * 2 + activePhases.length * colWidth + Math.max(0, activePhases.length - 1) * colGap);
  const canvasH = Math.max(680, maxColBottom);

  return { nodes: enriched, columns, canvasW, canvasH };
}

/**
 * Layout 2: Constelación Orgánica (Force-Directed amplio sin colisiones).
 */
function computeNetworkLayout(
  nodes: MindMapNode[],
  edges: MindMapEdge[]
): { nodes: EnrichedNode[]; canvasW: number; canvasH: number } {
  const enriched = enrichBaseNodes(nodes, edges);
  const canvasW = 1620;
  const canvasH = 980;
  const cx0 = canvasW / 2;
  const cy0 = canvasH / 2;

  if (enriched.length === 0) return { nodes: [], canvasW, canvasH };

  // Ordenar por grado para colocar el nodo de mayor centralidad cerca del centro
  const sortedByDegree = [...enriched].sort((a, b) => b.degree - a.degree);
  const hubId = sortedByDegree[0]?.id;

  enriched.forEach((n, idx) => {
    if (n.id === hubId) {
      n.cx = cx0;
      n.cy = cy0;
    } else {
      const ring = idx % 2 === 0 ? 310 : 450;
      const angle = (2 * Math.PI * idx) / Math.max(1, enriched.length - 1);
      n.cx = cx0 + Math.cos(angle) * ring * 1.15;
      n.cy = cy0 + Math.sin(angle) * ring * 0.78;
    }
  });

  const iterations = 90;
  for (let it = 0; it < iterations; it++) {
    for (let i = 0; i < enriched.length; i++) {
      for (let j = i + 1; j < enriched.length; j++) {
        const a = enriched[i];
        const b = enriched[j];
        const dx = b.cx - a.cx;
        const dy = b.cy - a.cy;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const minW = (a.width + b.width) / 2 + 44;
        const minH = (a.height + b.height) / 2 + 34;

        if (Math.abs(dx) < minW && Math.abs(dy) < minH) {
          const pushX = (dx >= 0 ? 1 : -1) * (minW - Math.abs(dx)) * 0.28;
          const pushY = (dy >= 0 ? 1 : -1) * (minH - Math.abs(dy)) * 0.28;
          if (a.id !== hubId) {
            a.cx -= pushX;
            a.cy -= pushY;
          }
          if (b.id !== hubId) {
            b.cx += pushX;
            b.cy += pushY;
          }
        } else if (dist < 240) {
          const force = ((240 - dist) / dist) * 0.16;
          if (a.id !== hubId) {
            a.cx -= dx * force;
            a.cy -= dy * force;
          }
          if (b.id !== hubId) {
            b.cx += dx * force;
            b.cy += dy * force;
          }
        }
      }
    }

    for (const edge of edges) {
      const src = enriched.find((n) => n.id === edge.from);
      const tgt = enriched.find((n) => n.id === edge.to);
      if (src && tgt) {
        const dx = tgt.cx - src.cx;
        const dy = tgt.cy - src.cy;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const targetDist = 290;
        const spring = ((dist - targetDist) / dist) * 0.04;
        if (src.id !== hubId) {
          src.cx += dx * spring;
          src.cy += dy * spring;
        }
        if (tgt.id !== hubId) {
          tgt.cx -= dx * spring;
          tgt.cy -= dy * spring;
        }
      }
    }

    for (const n of enriched) {
      if (n.id === hubId) continue;
      n.cx += (cx0 - n.cx) * 0.01;
      n.cy += (cy0 - n.cy) * 0.01;
      n.cx = Math.max(n.width / 2 + 48, Math.min(canvasW - n.width / 2 - 48, n.cx));
      n.cy = Math.max(n.height / 2 + 48, Math.min(canvasH - n.height / 2 - 48, n.cy));
    }
  }

  return { nodes: enriched, canvasW, canvasH };
}

function getNodeBorderPoint(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  width: number,
  height: number,
  padding = 5
) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (dx === 0 && dy === 0) return { x: toX, y: toY };
  const hw = width / 2 + padding;
  const hh = height / 2 + padding;
  const scale = Math.min(hw / (Math.abs(dx) || 0.0001), hh / (Math.abs(dy) || 0.0001));
  return { x: toX - dx * scale, y: toY - dy * scale };
}

export default function MindMapViewer({
  titulo,
  descripcion,
  nodos,
  aristas,
  contextData,
}: MindMapViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const graphGroupRef = useRef<SVGGElement>(null);

  // Modos y temas
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('flow');
  const [theme, setTheme] = useState<'editorial' | 'gabinete'>('editorial');
  const [inspectorTab, setInspectorTab] = useState<'concept' | 'charts'>('concept');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPanelOpen, setIsPanelOpen] = useState(true);

  // Transformaciones de lienzo
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ clientX: 0, clientY: 0, initialPanX: 0, initialPanY: 0 });

  // Nodos posicionados y columnas swimlane
  const [nodePositions, setNodePositions] = useState<EnrichedNode[]>([]);
  const [columns, setColumns] = useState<SwimlaneColumn[]>([]);
  const [canvasSize, setCanvasSize] = useState({ width: 1600, height: 760 });
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const draggingNodeRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const [draggingColumnPhase, setDraggingColumnPhase] = useState<CanonicalPhaseId | null>(null);
  const draggingColumnRef = useRef<{ phase: CanonicalPhaseId; lastX: number; lastY: number } | null>(null);

  // Interactividad y filtros
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [activePhaseFilter, setActivePhaseFilter] = useState<CanonicalPhaseId | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isolateMode, setIsolateMode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Progreso y modal
  const [visitedNodeIds, setVisitedNodeIds] = useState<Set<string>>(new Set());
  const [showMetaModal, setShowMetaModal] = useState(false);
  const [tourIndex, setTourIndex] = useState<number | null>(null);
  const [celebrated, setCelebrated] = useState(false);

  // Recalcular layout cuando cambia el artículo o el modo de grafo
  useEffect(() => {
    if (layoutMode === 'network') {
      const res = computeNetworkLayout(nodos, aristas);
      setNodePositions(res.nodes);
      setColumns([]);
      setCanvasSize({ width: res.canvasW, height: res.canvasH });
      setZoom(1);
      setPan({ x: 0, y: 0 });
      if (res.nodes.length > 0 && !selectedNodeId) {
        setSelectedNodeId(res.nodes[0].id);
        setVisitedNodeIds(new Set([res.nodes[0].id]));
      }
    } else {
      const res = computeFlowLayout(nodos, aristas);
      setNodePositions(res.nodes);
      setColumns(res.columns);
      setCanvasSize({ width: res.canvasW, height: res.canvasH });
      setZoom(1);
      setPan({ x: 0, y: 0 });
      if (res.nodes.length > 0 && !selectedNodeId) {
        setSelectedNodeId(res.nodes[0].id);
        setVisitedNodeIds(new Set([res.nodes[0].id]));
      }
    }
  }, [nodos, aristas, layoutMode]);

  // Reiniciar selección si cambia el artículo (título / nodos nuevos)
  useEffect(() => {
    if (nodos.length > 0) {
      setSelectedNodeId(nodos[0].id);
      setVisitedNodeIds(new Set([nodos[0].id]));
      setActivePhaseFilter(null);
      setIsolateMode(false);
      setTourIndex(null);
      setCelebrated(false);
      setSearchQuery('');
    }
  }, [titulo, nodos]);

  const screenToGraphCoords = useCallback((clientX: number, clientY: number) => {
    if (!svgRef.current || !graphGroupRef.current) return { x: clientX, y: clientY };
    const pt = svgRef.current.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = graphGroupRef.current.getScreenCTM();
    if (!ctm) return { x: clientX, y: clientY };
    const transformed = pt.matrixTransform(ctm.inverse());
    return { x: transformed.x, y: transformed.y };
  }, []);

  const handleSelectNode = useCallback(
    (nodeId: string) => {
      setSelectedNodeId(nodeId);
      setInspectorTab('concept');
      setIsPanelOpen(true);
      setVisitedNodeIds((prev) => {
        const next = new Set(prev);
        next.add(nodeId);
        if (next.size === nodos.length && nodos.length > 1 && !celebrated) {
          setCelebrated(true);
          try {
            confetti({
              particleCount: 80,
              spread: 70,
              origin: { y: 0.65 },
              colors: ['#01b4bc', '#fa5457', '#5fa55a', '#f6d51f', '#fa8925', '#9b82c3'],
            });
          } catch (_) {}
        }
        return next;
      });
    },
    [nodos.length, celebrated]
  );

  // Listeners de arrastre y pan fluido
  useEffect(() => {
    const handleWindowMouseMove = (e: MouseEvent) => {
      if (draggingColumnRef.current) {
        const coords = screenToGraphCoords(e.clientX, e.clientY);
        const { phase, lastX, lastY } = draggingColumnRef.current;
        const dx = coords.x - lastX;
        const dy = coords.y - lastY;
        draggingColumnRef.current.lastX = coords.x;
        draggingColumnRef.current.lastY = coords.y;

        setColumns((prev) =>
          prev.map((c) => (c.phase === phase ? { ...c, x: c.x + dx, y: c.y + dy } : c))
        );
        setNodePositions((prev) =>
          prev.map((n) => (n.phase === phase ? { ...n, cx: n.cx + dx, cy: n.cy + dy } : n))
        );
        return;
      }
      if (draggingNodeRef.current) {
        const coords = screenToGraphCoords(e.clientX, e.clientY);
        const { id, offsetX, offsetY } = draggingNodeRef.current;
        setNodePositions((prev) =>
          prev.map((n) => (n.id === id ? { ...n, cx: coords.x - offsetX, cy: coords.y - offsetY } : n))
        );
        return;
      }
      if (isPanningRef.current) {
        const dx = e.clientX - panStartRef.current.clientX;
        const dy = e.clientY - panStartRef.current.clientY;
        setPan({
          x: panStartRef.current.initialPanX + dx,
          y: panStartRef.current.initialPanY + dy,
        });
      }
    };

    const handleWindowMouseUp = () => {
      draggingColumnRef.current = null;
      draggingNodeRef.current = null;
      isPanningRef.current = false;
      setDraggingColumnPhase(null);
      setDraggingNodeId(null);
      setIsPanning(false);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [screenToGraphCoords]);

  const selectedNode = useMemo(
    () => nodePositions.find((n) => n.id === selectedNodeId) || null,
    [nodePositions, selectedNodeId]
  );

  const activeNeighborhood = useMemo(() => {
    const targetId = hoveredNodeId || selectedNodeId;
    if (!targetId) return new Set<string>();
    const set = new Set<string>([targetId]);
    aristas.forEach((edge) => {
      if (edge.from === targetId) set.add(edge.to);
      if (edge.to === targetId) set.add(edge.from);
    });
    return set;
  }, [hoveredNodeId, selectedNodeId, aristas]);

  const matchingNodeIds = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const q = searchQuery.toLowerCase().trim();
    return new Set(
      nodePositions
        .filter(
          (n) =>
            n.label.toLowerCase().includes(q) ||
            (n.role && n.role.toLowerCase().includes(q)) ||
            (n.descripcion && n.descripcion.toLowerCase().includes(q))
        )
        .map((n) => n.id)
    );
  }, [searchQuery, nodePositions]);

  // Analítica fiel del mapa
  const phaseDistribution = useMemo(() => {
    const counts = new Map<CanonicalPhaseId, number>();
    ORDERED_PHASES.forEach((p) => counts.set(p, 0));
    nodePositions.forEach((n) => counts.set(n.phase, (counts.get(n.phase) || 0) + 1));
    return ORDERED_PHASES.map((phase) => ({
      phase,
      meta: PHASE_META[phase],
      count: counts.get(phase) || 0,
      pct: nodePositions.length ? Math.round(((counts.get(phase) || 0) / nodePositions.length) * 100) : 0,
    })).filter((d) => d.count > 0);
  }, [nodePositions]);

  const topCentralNodes = useMemo(() => {
    return [...nodePositions].sort((a, b) => b.degree - a.degree).slice(0, 6);
  }, [nodePositions]);

  const quantitativeBars = useMemo(() => {
    return extractArticlePercentageBars(nodos, contextData?.narrative);
  }, [nodos, contextData?.narrative]);

  const supportingEvidence = useMemo(() => {
    if (!selectedNode) return [];
    return findSupportingEvidence(selectedNode, selectedNode.phase, contextData?.narrative);
  }, [selectedNode, contextData?.narrative]);

  const getNodeConnections = useCallback(
    (nodeId: string) => {
      const outgoing = aristas
        .filter((e) => e.from === nodeId)
        .map((e) => ({
          target: nodePositions.find((n) => n.id === e.to),
          label: e.label || 'se vincula con',
        }));
      const incoming = aristas
        .filter((e) => e.to === nodeId)
        .map((e) => ({
          target: nodePositions.find((n) => n.id === e.from),
          label: e.label || 'se fundamenta en',
        }));
      return { outgoing, incoming, all: [...outgoing, ...incoming] };
    },
    [aristas, nodePositions]
  );

  const focusOnNode = useCallback(
    (nodeId: string) => {
      const node = nodePositions.find((n) => n.id === nodeId);
      if (!node) return;
      handleSelectNode(nodeId);
      const centerX = canvasSize.width / 2;
      const centerY = canvasSize.height / 2;
      const targetZoom = Math.max(zoom, 1.15);
      setZoom(targetZoom);
      setPan({
        x: (centerX - node.cx) * targetZoom,
        y: (centerY - node.cy) * targetZoom,
      });
    },
    [nodePositions, handleSelectNode, canvasSize, zoom]
  );

  const handleStartTour = useCallback(() => {
    if (nodePositions.length === 0) return;
    const nextIdx = tourIndex === null ? 0 : (tourIndex + 1) % nodePositions.length;
    setTourIndex(nextIdx);
    focusOnNode(nodePositions[nextIdx].id);
  }, [nodePositions, tourIndex, focusOnNode]);

  // Atajos de teclado (←/→ tour guiado, Esc limpiar filtros)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Escape') {
        setIsolateMode(false);
        setActivePhaseFilter(null);
      } else if (e.key === 'ArrowRight' && nodePositions.length > 0) {
        const idx = nodePositions.findIndex((n) => n.id === selectedNodeId);
        const next = nodePositions[(idx + 1) % nodePositions.length];
        if (next) focusOnNode(next.id);
      } else if (e.key === 'ArrowLeft' && nodePositions.length > 0) {
        const idx = nodePositions.findIndex((n) => n.id === selectedNodeId);
        const prev = nodePositions[(idx - 1 + nodePositions.length) % nodePositions.length];
        if (prev) focusOnNode(prev.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [nodePositions, selectedNodeId, focusOnNode]);

  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.18, 2.6));
  const handleZoomOut = () => setZoom((z) => Math.max(z - 0.18, 0.45));
  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsolateMode(false);
    setActivePhaseFilter(null);
    if (layoutMode === 'network') {
      const res = computeNetworkLayout(nodos, aristas);
      setNodePositions(res.nodes);
      setColumns([]);
      setCanvasSize({ width: res.canvasW, height: res.canvasH });
    } else if (layoutMode === 'flow') {
      const res = computeFlowLayout(nodos, aristas);
      setNodePositions(res.nodes);
      setColumns(res.columns);
      setCanvasSize({ width: res.canvasW, height: res.canvasH });
    }
  };

  const handleSvgWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.09 : 0.91;
    setZoom((z) => Math.max(0.45, Math.min(2.6, z * factor)));
  };

  const handleSvgMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-interactive="true"]')) return;
    isPanningRef.current = true;
    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      initialPanX: pan.x,
      initialPanY: pan.y,
    };
  };

  const handleColumnMouseDown = (e: React.MouseEvent, col: SwimlaneColumn) => {
    e.stopPropagation();
    e.preventDefault();
    const coords = screenToGraphCoords(e.clientX, e.clientY);
    draggingColumnRef.current = {
      phase: col.phase,
      lastX: coords.x,
      lastY: coords.y,
    };
    setDraggingColumnPhase(col.phase);
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: EnrichedNode) => {
    e.stopPropagation();
    e.preventDefault();
    handleSelectNode(node.id);
    const coords = screenToGraphCoords(e.clientX, e.clientY);
    draggingNodeRef.current = {
      id: node.id,
      offsetX: coords.x - node.cx,
      offsetY: coords.y - node.cy,
    };
    setDraggingNodeId(node.id);
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleCopyConcept = (node: EnrichedNode) => {
    const citation = `${node.label} [${PHASE_META[node.phase].label}]: ${node.descripcion || ''} — ${contextData?.authors || 'Revista Ocnos'} (${contextData?.metadata?.year || ''})`;
    navigator.clipboard.writeText(citation);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const isDark = theme === 'gabinete';
  const isAllExplored = nodePositions.length > 0 && visitedNodeIds.size === nodePositions.length;

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full flex-1 flex flex-col min-h-0 overflow-hidden transition-colors duration-300 ${
        isDark ? 'bg-[#0b131e] text-[#f1f5f9]' : 'bg-[#fbf9f5] text-[#183446]'
      } ${isFullscreen ? 'fixed inset-0 z-[10000] p-3' : 'p-2 sm:p-2.5'}`}
      role="region"
      aria-label={`Mapa conceptual interactivo: ${titulo}`}
    >
      {/* =================================================================== */}
      {/* 1. BARRA SUPERIOR EDITORIAL Y CONTROLES DE MODO                     */}
      {/* =================================================================== */}
      <div
        className={`flex flex-col xl:flex-row xl:items-center justify-between gap-2 pb-2 mb-2 border-b shrink-0 ${
          isDark ? 'border-slate-800/80' : 'border-slate-200/80'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[10px] font-sans font-bold tracking-[0.16em] uppercase">
            <span className={isDark ? 'text-ocnos-cyan' : 'text-ocnos-cyan-dark'}>
              ARQUITECTURA EPISTÉMICA IMRyD
            </span>
            <span className="opacity-40">•</span>
            <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
              {nodePositions.length} conceptos verificados · {aristas.length} relaciones
            </span>
          </div>
          <h3
            className={`font-serif text-sm sm:text-lg font-bold tracking-tight leading-snug truncate ${
              isDark ? 'text-white' : 'text-[#183446]'
            }`}
          >
            {titulo}
          </h3>
        </div>

        {/* Controles */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Selector de 3 Vistas: Flujo IMRyD / Red / Analítica */}
          <div
            className={`p-0.5 rounded-xl border flex items-center ${
              isDark ? 'bg-slate-900/90 border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
            }`}
          >
            <button
              onClick={() => setLayoutMode('flow')}
              className={`px-2.5 py-1 rounded-lg text-xs font-sans font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                layoutMode === 'flow'
                  ? 'bg-[#183446] text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Vista estructurada por columnas IMRyD"
            >
              <Layers size={13} />
              <span>Flujo IMRyD</span>
            </button>
            <button
              onClick={() => setLayoutMode('network')}
              className={`px-2.5 py-1 rounded-lg text-xs font-sans font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                layoutMode === 'network'
                  ? 'bg-[#183446] text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Vista de constelación orgánica arrastrable"
            >
              <Network size={13} />
              <span className="hidden sm:inline">Red</span>
            </button>
            <button
              onClick={() => setLayoutMode('analytics')}
              className={`px-2.5 py-1 rounded-lg text-xs font-sans font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
                layoutMode === 'analytics'
                  ? 'bg-[#183446] text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Gráficos de evidencia, centralidad y esquema por fases"
            >
              <BarChart3 size={13} />
              <span className="hidden sm:inline">Analítica</span>
            </button>
          </div>

          {/* Buscador */}
          <div className="relative">
            <Search
              size={13}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar concepto..."
              className={`h-8 pl-7 pr-6 text-xs rounded-xl font-sans outline-none transition-all w-32 sm:w-40 ${
                isDark
                  ? 'bg-slate-900/90 text-white placeholder-slate-500 border border-slate-800 focus:border-ocnos-cyan'
                  : 'bg-white text-slate-800 placeholder-slate-400 border border-slate-200 focus:border-ocnos-cyan shadow-2xs'
              }`}
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X size={11} />
              </button>
            )}
          </div>

          {/* Tour guiado */}
          <button
            onClick={handleStartTour}
            className={`h-8 px-2.5 rounded-xl border text-xs font-sans font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              tourIndex !== null
                ? 'bg-[#fa8925] text-white border-[#fa8925] shadow-xs'
                : isDark
                ? 'bg-slate-900/80 border-slate-800 hover:bg-slate-800 text-amber-300'
                : 'bg-white border-slate-200 hover:bg-amber-50 text-amber-800 shadow-2xs'
            }`}
            title="Recorrer conceptos paso a paso (o usa flechas ← →)"
          >
            <Play size={12} className={tourIndex !== null ? 'fill-white' : ''} />
            <span>{tourIndex !== null ? `${tourIndex + 1}/${nodePositions.length}` : 'Tour'}</span>
          </button>

          {/* Metadatos */}
          <button
            onClick={() => setShowMetaModal(true)}
            className={`h-8 px-2.5 rounded-xl border text-xs font-sans font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              isDark
                ? 'bg-slate-900/80 border-slate-800 hover:bg-slate-800 text-ocnos-coral'
                : 'bg-white border-slate-200 hover:bg-ocnos-coral-light text-ocnos-coral-dark shadow-2xs'
            }`}
            title="Ver ficha bibliográfica del artículo"
          >
            <FileText size={13} />
            <span className="hidden md:inline">Ficha</span>
          </button>

          {/* Controles de lienzo */}
          {layoutMode !== 'analytics' && (
            <>
              <button
                onClick={handleZoomIn}
                className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-slate-900/80 border-slate-800 hover:bg-slate-800 text-slate-200'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700 shadow-2xs'
                }`}
                title="Acercar zoom"
                aria-label="Acercar zoom"
              >
                <ZoomIn size={14} />
              </button>
              <button
                onClick={handleZoomOut}
                className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-slate-900/80 border-slate-800 hover:bg-slate-800 text-slate-200'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700 shadow-2xs'
                }`}
                title="Alejar zoom"
                aria-label="Alejar zoom"
              >
                <ZoomOut size={14} />
              </button>
              <button
                onClick={handleResetView}
                className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-slate-900/80 border-slate-800 hover:bg-slate-800 text-slate-200'
                    : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700 shadow-2xs'
                }`}
                title="Encuadrar todo y limpiar filtros"
                aria-label="Encuadrar todo"
              >
                <Scan size={14} />
              </button>
            </>
          )}

          {/* Tema */}
          <button
            onClick={() => setTheme(isDark ? 'editorial' : 'gabinete')}
            className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              isDark
                ? 'bg-slate-900/80 border-slate-800 hover:bg-slate-800 text-amber-300'
                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700 shadow-2xs'
            }`}
            title={`Cambiar a modo ${isDark ? 'Editorial claro' : 'Gabinete nocturno'}`}
            aria-label="Cambiar tema"
          >
            <Sparkles size={14} />
          </button>

          {/* Fullscreen */}
          <button
            onClick={toggleFullscreen}
            className={`h-8 w-8 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              isDark
                ? 'bg-slate-900/80 border-slate-800 hover:bg-slate-800 text-slate-200'
                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700 shadow-2xs'
            }`}
            title={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
            aria-label="Pantalla completa"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. BARRA INTERACTIVA DE FASES IMRyD (FILTRO + DISTRIBUCIÓN VISUAL)  */}
      {/* =================================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 shrink-0">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none no-scrollbar py-0.5">
          <button
            onClick={() => setActivePhaseFilter(null)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-sans font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0 border ${
              activePhaseFilter === null
                ? 'bg-[#183446] text-white border-[#183446] shadow-2xs'
                : isDark
                ? 'bg-slate-900/70 text-slate-300 border-slate-800 hover:border-slate-600'
                : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
            }`}
          >
            <Filter size={11} />
            <span>Todas ({nodePositions.length})</span>
          </button>

          {phaseDistribution.map(({ phase, meta, count }) => {
            const active = activePhaseFilter === phase;
            return (
              <button
                key={phase}
                onClick={() => setActivePhaseFilter(active ? null : phase)}
                className="px-2.5 py-1 rounded-full text-[11px] font-sans font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 border"
                style={{
                  backgroundColor: active ? meta.color : isDark ? meta.bgDark : meta.bgLight,
                  color: active ? '#ffffff' : isDark ? meta.textDark : meta.textLight,
                  borderColor: active ? meta.color : isDark ? meta.borderDark : meta.borderLight,
                }}
                title={`${meta.label}: ${meta.description}`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? '#ffffff' : meta.color }}
                />
                <span>{meta.shortLabel}</span>
                <span className="opacity-75 font-extrabold">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Mini barra proporcional apilada de densidad epistémica */}
        <div
          className="hidden lg:flex items-center gap-2 shrink-0"
          title="Distribución porcentual de conceptos por fase científica IMRyD"
        >
          <span className={`text-[10px] font-sans font-semibold uppercase tracking-wider ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            Balance IMRyD
          </span>
          <div className="w-36 h-2.5 rounded-full overflow-hidden flex bg-slate-200/60 dark:bg-slate-800 shadow-inner">
            {phaseDistribution.map(({ phase, meta, pct }) => (
              <div
                key={`bar-${phase}`}
                onClick={() => setActivePhaseFilter(activePhaseFilter === phase ? null : phase)}
                style={{ width: `${pct}%`, backgroundColor: meta.color }}
                className="h-full cursor-pointer transition-opacity hover:opacity-80"
                title={`${meta.label}: ${pct}%`}
              />
            ))}
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 3. CUERPO PRINCIPAL: LIENZO VISUAL O ANALÍTICA + INSPECTOR FIEL     */}
      {/* =================================================================== */}
      <div
        className={`relative w-full h-full flex-1 min-h-0 rounded-2xl overflow-hidden border flex ${
          isDark ? 'border-slate-800' : 'border-slate-200/90'
        }`}
      >
        {layoutMode !== 'analytics' ? (
          /* --------------------------------------------------------------- */
          /* LIENZO VECTORIAL INTERACTIVO (FLUJO IMRyD O RED ORGÁNICA)       */
          /* --------------------------------------------------------------- */
          <div
            className={`relative w-full h-full flex-1 overflow-hidden select-none transition-colors duration-300 ${
              isDark ? 'bg-[#080f18]' : 'bg-[#f8f6f1]'
            }`}
          >
            {/* Trama sutil de fondo */}
            <div
              className="absolute inset-0 pointer-events-none opacity-30"
              style={{
                backgroundImage: `radial-gradient(${isDark ? '#334155' : '#cbd5e1'} 0.9px, transparent 0.9px)`,
                backgroundSize: '22px 22px',
              }}
            />

            {/* Indicador flotante superior izquierdo */}
            <div
              className={`absolute top-3 left-3 z-10 px-3 py-1.5 rounded-full backdrop-blur-md border text-[11px] font-sans pointer-events-none flex items-center gap-2 ${
                isDark
                  ? 'bg-slate-900/85 border-slate-800 text-slate-300'
                  : 'bg-white/90 border-slate-200 text-slate-600 shadow-2xs'
              }`}
            >
              <Compass size={13} className="text-ocnos-cyan" />
              <span>
                {layoutMode === 'flow'
                  ? 'Arrastra columnas (desde su título) o nodos libremente • Rueda para zoom'
                  : 'Arrastra conceptos libremente • Rueda para zoom'}
              </span>
            </div>

            {/* Botón para reabrir panel lateral */}
            {!isPanelOpen && selectedNode && (
              <button
                onClick={() => setIsPanelOpen(true)}
                className={`absolute top-3 right-3 z-10 px-3 py-1.5 rounded-full backdrop-blur-md border text-xs font-sans font-bold flex items-center gap-1.5 shadow-md cursor-pointer transition-all hover:scale-105 ${
                  isDark
                    ? 'bg-slate-900/90 border-slate-700 text-ocnos-cyan'
                    : 'bg-white/95 border-slate-200 text-[#183446]'
                }`}
              >
                <PanelRightOpen size={14} />
                <span>Ver Ficha: {selectedNode.label.slice(0, 22)}</span>
              </button>
            )}

            {/* Minimapa interactivo (esquina inferior izquierda) */}
            <div
              className={`hidden sm:block absolute bottom-3 left-3 z-10 rounded-xl border p-1.5 backdrop-blur-md shadow-md ${
                isDark ? 'bg-slate-900/85 border-slate-800' : 'bg-white/90 border-slate-200'
              }`}
              title="Minimapa de la red conceptual (clic en un nodo para centrarlo)"
            >
              <svg
                width="144"
                height="82"
                viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
                className="block rounded-lg overflow-hidden"
              >
                <rect
                  x={0}
                  y={0}
                  width={canvasSize.width}
                  height={canvasSize.height}
                  fill={isDark ? '#0b131e' : '#f1f5f9'}
                />
                {aristas.map((e, idx) => {
                  const s = nodePositions.find((n) => n.id === e.from);
                  const t = nodePositions.find((n) => n.id === e.to);
                  if (!s || !t) return null;
                  return (
                    <line
                      key={`mm-e-${idx}`}
                      x1={s.cx}
                      y1={s.cy}
                      x2={t.cx}
                      y2={t.cy}
                      stroke={isDark ? '#334155' : '#94a3b8'}
                      strokeWidth="6"
                      opacity="0.5"
                    />
                  );
                })}
                {nodePositions.map((n) => {
                  const isSel = n.id === selectedNodeId;
                  return (
                    <rect
                      key={`mm-n-${n.id}`}
                      x={n.cx - n.width / 2}
                      y={n.cy - n.height / 2}
                      width={n.width}
                      height={n.height}
                      rx={14}
                      fill={n.phaseColor}
                      stroke={isSel ? '#ffffff' : 'none'}
                      strokeWidth={isSel ? 18 : 0}
                      className="cursor-pointer"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        focusOnNode(n.id);
                      }}
                    />
                  );
                })}
              </svg>
            </div>

            {/* Barra de progreso de descubrimiento (inferior centro) */}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 pointer-events-auto">
              <div
                className={`px-3.5 py-1.5 rounded-full backdrop-blur-md border shadow-md flex items-center gap-2.5 text-xs font-sans transition-all ${
                  isAllExplored
                    ? 'bg-emerald-600/95 text-white border-emerald-400'
                    : isDark
                    ? 'bg-slate-900/90 border-slate-700 text-slate-200'
                    : 'bg-white/95 border-slate-200 text-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold whitespace-nowrap">
                  {isAllExplored ? (
                    <Award size={14} className="text-amber-300 animate-bounce" />
                  ) : (
                    <GitBranch size={13} className="text-ocnos-cyan" />
                  )}
                  <span>
                    {isAllExplored
                      ? '¡Red conceptual completada!'
                      : `${visitedNodeIds.size}/${nodePositions.length} explorados`}
                  </span>
                </div>
                <div className="hidden md:flex items-center gap-1">
                  {nodePositions.map((n) => {
                    const isVisited = visitedNodeIds.has(n.id);
                    const isSel = n.id === selectedNodeId;
                    return (
                      <button
                        key={`dot-${n.id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          focusOnNode(n.id);
                        }}
                        style={{
                          backgroundColor: isVisited
                            ? isAllExplored
                              ? '#ffffff'
                              : n.phaseColor
                            : isDark
                            ? '#334155'
                            : '#cbd5e1',
                        }}
                        className={`w-2.5 h-2.5 rounded-full transition-all cursor-pointer ${
                          isSel ? 'ring-2 ring-offset-1 ring-[#fa8925] scale-125' : 'hover:scale-125'
                        }`}
                        title={`${PHASE_META[n.phase].label}: ${n.label}`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            {/* SVG PRINCIPAL */}
            <svg
              ref={svgRef}
              viewBox={`0 0 ${canvasSize.width} ${canvasSize.height}`}
              className="w-full h-full block cursor-grab active:cursor-grabbing select-none"
              style={{ overflow: 'visible' }}
              preserveAspectRatio="xMidYMid meet"
              onMouseDown={handleSvgMouseDown}
              onWheel={handleSvgWheel}
            >
              <defs>
                <marker
                  id="ocnosArrowActive"
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="6.5"
                  markerHeight="6.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 1 1.5 L 8.5 5 L 1 8.5 Z" fill={isDark ? '#38bdf8' : '#007782'} />
                </marker>
                <marker
                  id="ocnosArrowSoft"
                  viewBox="0 0 10 10"
                  refX="7"
                  refY="5"
                  markerWidth="5.5"
                  markerHeight="5.5"
                  orient="auto-start-reverse"
                >
                  <path d="M 1 2 L 8 5 L 1 8 Z" fill={isDark ? '#475569' : '#94a3b8'} opacity="0.7" />
                </marker>

                <filter id="cardElevation" x="-12%" y="-12%" width="124%" height="128%">
                  <feDropShadow dx="0" dy="4" stdDeviation="6" floodColor="#0b1d2a" floodOpacity={isDark ? '0.45' : '0.1'} />
                </filter>
                <filter id="cardActiveGlow" x="-20%" y="-20%" width="140%" height="145%">
                  <feDropShadow dx="0" dy="0" stdDeviation="9" floodColor="#01b4bc" floodOpacity="0.45" />
                </filter>
              </defs>

              <g
                ref={graphGroupRef}
                transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}
                style={{
                  transition: isPanning || draggingNodeId || draggingColumnPhase ? 'none' : 'transform 0.18s ease-out',
                }}
              >
                {/* Bandas verticales de columnas IMRyD arrastrables libremente (solo en modo Flujo) */}
                {layoutMode === 'flow' && columns.length > 0 && (
                  <g className="swimlanes-layer">
                    {columns.map((col, cIdx) => {
                      const meta = PHASE_META[col.phase];
                      const isPhaseDimmed = activePhaseFilter !== null && activePhaseFilter !== col.phase;
                      const isDraggingCol = draggingColumnPhase === col.phase;
                      return (
                        <g
                          key={`col-${col.phase}`}
                          transform={`translate(${col.x}, ${col.y})`}
                          opacity={isPhaseDimmed ? 0.25 : 1}
                        >
                          <rect
                            x={0}
                            y={20}
                            width={col.width}
                            height={canvasSize.height - 40}
                            rx={18}
                            fill={isDark ? meta.bgDark : meta.bgLight}
                            fillOpacity={isDraggingCol ? (isDark ? 0.7 : 0.9) : isDark ? 0.45 : 0.65}
                            stroke={isDraggingCol ? meta.color : isDark ? meta.borderDark : meta.borderLight}
                            strokeWidth={isDraggingCol ? 2.2 : 1}
                            strokeDasharray={isDraggingCol ? 'none' : '4 4'}
                            className="pointer-events-none"
                          />
                          {/* Encabezado interactivo arrastrable de columna */}
                          <g
                            data-interactive="true"
                            onMouseDown={(e) => handleColumnMouseDown(e, col)}
                            className="cursor-grab active:cursor-grabbing select-none"
                          >
                            <title>{`Arrastra para mover la columna ${meta.label}`}</title>
                            <rect
                              x={12}
                              y={30}
                              width={col.width - 24}
                              height={32}
                              rx={10}
                              fill={meta.color}
                              stroke={isDraggingCol ? '#ffffff' : 'none'}
                              strokeWidth={isDraggingCol ? 1.8 : 0}
                            />
                            {/* Icono de agarre (6 puntos) a la izquierda */}
                            <g fill="#ffffff" fillOpacity="0.8" transform="translate(22, 40)">
                              <circle cx="0" cy="0" r="1.4" />
                              <circle cx="4.5" cy="0" r="1.4" />
                              <circle cx="0" cy="5.5" r="1.4" />
                              <circle cx="4.5" cy="5.5" r="1.4" />
                              <circle cx="0" cy="11" r="1.4" />
                              <circle cx="4.5" cy="11" r="1.4" />
                            </g>
                            <text
                              x={col.width / 2 + 6}
                              y={50}
                              textAnchor="middle"
                              fill="#ffffff"
                              fontSize="11"
                              fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
                              fontWeight="800"
                              letterSpacing="0.8px"
                              className="pointer-events-none"
                            >
                              {`${cIdx + 1}. ${meta.label.toUpperCase()} (${col.count})`}
                            </text>
                          </g>
                        </g>
                      );
                    })}
                  </g>
                )}

                {/* CAPA DE ARISTAS */}
                <g className="edges-layer">
                  {aristas.map((edge, idx) => {
                    const source = nodePositions.find((n) => n.id === edge.from);
                    const target = nodePositions.find((n) => n.id === edge.to);
                    if (!source || !target) return null;

                    const isConnectedToActive =
                      activeNeighborhood.has(source.id) && activeNeighborhood.has(target.id);
                    const phaseMatch =
                      activePhaseFilter === null ||
                      source.phase === activePhaseFilter ||
                      target.phase === activePhaseFilter;

                    if (isolateMode && !isConnectedToActive) return null;

                    const isDimmed =
                      !phaseMatch || ((hoveredNodeId || selectedNodeId) && !isConnectedToActive);

                    const startPt = getNodeBorderPoint(
                      target.cx,
                      target.cy,
                      source.cx,
                      source.cy,
                      source.width,
                      source.height,
                      2
                    );
                    const endPt = getNodeBorderPoint(
                      source.cx,
                      source.cy,
                      target.cx,
                      target.cy,
                      target.width,
                      target.height,
                      7
                    );

                    const dx = endPt.x - startPt.x;
                    const dy = endPt.y - startPt.y;
                    const isHorizontal = Math.abs(dx) > Math.abs(dy) * 0.6;
                    let pathD: string;
                    let labelX: number;
                    let labelY: number;

                    if (layoutMode === 'flow' && isHorizontal) {
                      const cpOffset = Math.max(45, Math.abs(dx) * 0.42);
                      const dir = dx >= 0 ? 1 : -1;
                      const c1x = startPt.x + cpOffset * dir;
                      const c1y = startPt.y;
                      const c2x = endPt.x - cpOffset * dir;
                      const c2y = endPt.y;
                      pathD = `M ${startPt.x} ${startPt.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${endPt.x} ${endPt.y}`;
                      labelX = (startPt.x + endPt.x) / 2;
                      labelY = (startPt.y + endPt.y) / 2 - 8;
                    } else {
                      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
                      const curve = Math.min(dist * 0.16, 36);
                      const nx = -dy / dist;
                      const ny = dx / dist;
                      const mx = (startPt.x + endPt.x) / 2 + nx * curve;
                      const my = (startPt.y + endPt.y) / 2 + ny * curve;
                      pathD = `M ${startPt.x} ${startPt.y} Q ${mx} ${my} ${endPt.x} ${endPt.y}`;
                      labelX = mx;
                      labelY = my;
                    }

                    const strokeColor = isConnectedToActive
                      ? isDark
                        ? '#38bdf8'
                        : '#007782'
                      : isDark
                      ? '#334155'
                      : '#94a3b8';

                    return (
                      <g
                        key={`edge-${idx}`}
                        opacity={isDimmed ? 0.18 : 1}
                        className="transition-opacity duration-200"
                      >
                        <path
                          id={`edge-path-${idx}`}
                          d={pathD}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={isConnectedToActive ? 2.5 : 1.35}
                          strokeDasharray={isConnectedToActive ? 'none' : '4 4'}
                          markerEnd={isConnectedToActive ? 'url(#ocnosArrowActive)' : 'url(#ocnosArrowSoft)'}
                        />

                        {/* Pulso direccional animado solo en las conexiones activas */}
                        {isConnectedToActive && (
                          <circle r="3.4" fill={isDark ? '#7dd3fc' : '#fa8925'}>
                            <animateMotion dur="2.2s" repeatCount="indefinite" path={pathD} />
                          </circle>
                        )}

                        {/* Etiqueta de relación (visible si está activa o en foco) */}
                        {edge.label && isConnectedToActive && (() => {
                          const shown =
                            edge.label.length > 34 ? edge.label.slice(0, 32).trimEnd() + '…' : edge.label;
                          const labelW = estimateTextWidth(shown, 10) + 16;
                          return (
                            <g transform={`translate(${labelX}, ${labelY})`} className="pointer-events-none">
                              <rect
                                x={-labelW / 2}
                                y={-9.5}
                                width={labelW}
                                height={19}
                                rx={9}
                                fill={isDark ? '#0f1c2b' : '#ffffff'}
                                stroke={isDark ? '#38bdf8' : '#007782'}
                                strokeWidth="1.2"
                              />
                              <text
                                x={0}
                                y={3.5}
                                textAnchor="middle"
                                fill={isDark ? '#bae6fd' : '#005b63'}
                                fontSize="10"
                                fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
                                fontWeight="700"
                              >
                                {shown}
                              </text>
                            </g>
                          );
                        })()}
                      </g>
                    );
                  })}
                </g>

                {/* CAPA DE NODOS EDITORIALES CON FASE REAL Y MÉTRICAS */}
                <g className="nodes-layer">
                  {nodePositions.map((node) => {
                    const isSelected = selectedNodeId === node.id;
                    const isHovered = hoveredNodeId === node.id;
                    const isInNeighborhood = activeNeighborhood.has(node.id);
                    const isMatchSearch = matchingNodeIds ? matchingNodeIds.has(node.id) : true;
                    const isMatchPhase = activePhaseFilter === null || activePhaseFilter === node.phase;
                    const isVisited = visitedNodeIds.has(node.id);

                    if (isolateMode && !isInNeighborhood) return null;

                    const isDimmed =
                      !isMatchPhase ||
                      (matchingNodeIds && !isMatchSearch) ||
                      ((hoveredNodeId || selectedNodeId) && !isInNeighborhood);

                    const halfW = node.width / 2;
                    const halfH = node.height / 2;
                    const phaseMeta = PHASE_META[node.phase];
                    const indentX = -halfW + 16;
                    const primaryMetric = node.metrics[0]?.raw;
                    const citationBadge =
                      node.citations.length > 0 ? `${node.citations.length} ref.` : null;

                    return (
                      <g
                        key={node.id}
                        data-interactive="true"
                        transform={`translate(${node.cx}, ${node.cy})`}
                        className="cursor-grab active:cursor-grabbing select-none"
                        onMouseDown={(e) => handleNodeMouseDown(e, node)}
                        onClick={() => handleSelectNode(node.id)}
                        onMouseEnter={() => setHoveredNodeId(node.id)}
                        onMouseLeave={() => setHoveredNodeId(null)}
                        opacity={isDimmed ? 0.24 : 1}
                        filter={isSelected ? 'url(#cardActiveGlow)' : 'url(#cardElevation)'}
                      >
                        {/* Tarjeta principal */}
                        <rect
                          x={-halfW}
                          y={-halfH}
                          width={node.width}
                          height={node.height}
                          rx={14}
                          fill={isDark ? '#132030' : '#ffffff'}
                          stroke={
                            isSelected
                              ? '#01b4bc'
                              : isHovered
                              ? node.phaseColor
                              : isDark
                              ? '#25394f'
                              : '#dbe4ec'
                          }
                          strokeWidth={isSelected ? 2.4 : isHovered ? 1.8 : 1.1}
                        />

                        {/* Barra de color de fase IMRyD a la izquierda */}
                        <rect
                          x={-halfW + 3}
                          y={-halfH + 6}
                          width={6}
                          height={node.height - 12}
                          rx={3}
                          fill={node.phaseColor}
                        />

                        {/* Etiqueta de fase científica REAL */}
                        <text
                          x={indentX}
                          y={-halfH + 17}
                          fill={isDark ? phaseMeta.textDark : phaseMeta.textLight}
                          fontSize="8.8"
                          fontFamily="Plus Jakarta Sans, system-ui, sans-serif"
                          fontWeight="800"
                          letterSpacing="0.7px"
                        >
                          {phaseMeta.label.toUpperCase()}
                        </text>

                        {/* Badge de grado (conexiones) */}
                        <g transform={`translate(${halfW - 18}, ${-halfH + 15})`}>
                          <circle
                            r="9"
                            fill={isDark ? '#1e3247' : '#f1f5f9'}
                            stroke={isDark ? '#334e68' : '#cbd5e1'}
                            strokeWidth="0.9"
                          />
                          <text
                            textAnchor="middle"
                            y="3.2"
                            fill={isDark ? '#cbd5e1' : '#334155'}
                            fontSize="9"
                            fontFamily="Plus Jakarta Sans, sans-serif"
                            fontWeight="800"
                          >
                            {node.degree}
                          </text>
                        </g>

                        {/* Indicador de no visitado */}
                        {!isVisited && (
                          <circle
                            cx={halfW - 4}
                            cy={-halfH + 4}
                            r="4"
                            fill="#fa5457"
                            stroke="#ffffff"
                            strokeWidth="1.2"
                          />
                        )}

                        {/* Título del concepto en Playfair Display */}
                        {node.lines.map((line, li) => (
                          <text
                            key={`l-${node.id}-${li}`}
                            x={indentX}
                            y={-halfH + 36 + li * node.lineHeight}
                            fill={isDark ? '#f8fafc' : '#10293a'}
                            fontSize={node.fontSize}
                            fontFamily="Playfair Display, Georgia, serif"
                            fontWeight="700"
                          >
                            {line}
                          </text>
                        ))}

                        {/* Chips inferiores de evidencia real (métrica o citas) */}
                        {(primaryMetric || citationBadge) && (
                          <g transform={`translate(${indentX}, ${halfH - 17})`}>
                            {primaryMetric && (() => {
                              const w = Math.min(115, estimateTextWidth(primaryMetric, 9) + 14);
                              return (
                                <g>
                                  <rect
                                    x={0}
                                    y={-6}
                                    width={w}
                                    height={16}
                                    rx={6}
                                    fill={isDark ? phaseMeta.bgDark : phaseMeta.bgLight}
                                    stroke={isDark ? phaseMeta.borderDark : phaseMeta.borderLight}
                                    strokeWidth="0.8"
                                  />
                                  <text
                                    x={w / 2}
                                    y={5}
                                    textAnchor="middle"
                                    fill={isDark ? phaseMeta.textDark : phaseMeta.textLight}
                                    fontSize="8.8"
                                    fontFamily="Plus Jakarta Sans, sans-serif"
                                    fontWeight="700"
                                  >
                                    {primaryMetric.slice(0, 16)}
                                  </text>
                                </g>
                              );
                            })()}
                            {citationBadge && (() => {
                              const offsetX = primaryMetric
                                ? Math.min(115, estimateTextWidth(primaryMetric, 9) + 14) + 6
                                : 0;
                              return (
                                <g transform={`translate(${offsetX}, 0)`}>
                                  <rect
                                    x={0}
                                    y={-6}
                                    width={44}
                                    height={16}
                                    rx={6}
                                    fill={isDark ? '#1e293b' : '#f1f5f9'}
                                  />
                                  <text
                                    x={22}
                                    y={5}
                                    textAnchor="middle"
                                    fill={isDark ? '#94a3b8' : '#475569'}
                                    fontSize="8.5"
                                    fontFamily="Plus Jakarta Sans, sans-serif"
                                    fontWeight="700"
                                  >
                                    {citationBadge}
                                  </text>
                                </g>
                              );
                            })()}
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              </g>
            </svg>
          </div>
        ) : (
          /* --------------------------------------------------------------- */
          /* VISTA 3: ANALÍTICA VISUAL & ESQUEMA ESTRUCTURADO POR FASES      */
          /* --------------------------------------------------------------- */
          <div
            className={`w-full h-full flex-1 p-4 sm:p-6 overflow-y-auto scrollbar-thin ${
              isDark ? 'bg-[#080f18]' : 'bg-[#f8f6f1]'
            }`}
          >
            <div className="max-w-5xl mx-auto space-y-6">
              {/* Fila de Gráficos Empíricos del Artículo */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Gráfico 1: Distribución Epistémica IMRyD */}
                <div
                  className={`p-4 rounded-2xl border ${
                    isDark ? 'bg-[#101c2a] border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h4 className={`font-serif font-bold text-sm ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                      Arquitectura por Fases IMRyD
                    </h4>
                    <span className="text-[11px] font-sans text-slate-400">
                      {nodePositions.length} conceptos
                    </span>
                  </div>
                  <div className="space-y-2">
                    {phaseDistribution.map(({ phase, meta, count, pct }) => (
                      <div key={`chart-p-${phase}`} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-sans">
                          <span className="font-semibold flex items-center gap-1.5">
                            <span style={{ color: meta.color }}>{getPhaseIcon(phase, 13)}</span>
                            <span>{meta.label}</span>
                          </span>
                          <span className="font-bold opacity-80">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{ width: `${pct}%`, backgroundColor: meta.color }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Gráfico 2: Centralidad Conceptual (Nodos más influyentes) */}
                <div
                  className={`p-4 rounded-2xl border ${
                    isDark ? 'bg-[#101c2a] border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h4 className={`font-serif font-bold text-sm ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                      Nodos de Mayor Centralidad
                    </h4>
                    <span className="text-[11px] font-sans text-slate-400">
                      Conexiones entrantes + salientes
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {topCentralNodes.map((n) => {
                      const maxDeg = Math.max(1, topCentralNodes[0]?.degree || 1);
                      const pct = Math.round((n.degree / maxDeg) * 100);
                      return (
                        <button
                          key={`cent-${n.id}`}
                          onClick={() => handleSelectNode(n.id)}
                          className="w-full text-left group cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs font-sans mb-0.5 gap-2">
                            <span className={`font-semibold truncate group-hover:text-ocnos-cyan transition-colors ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                              {n.label}
                            </span>
                            <span className="text-[11px] font-bold shrink-0 opacity-75">
                              {n.degree} vínculos
                            </span>
                          </div>
                          <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                            <div
                              className="h-full rounded-full transition-all duration-500"
                              style={{ width: `${pct}%`, backgroundColor: n.phaseColor }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Gráfico 3 (condicional): Cifras Cuantitativas Reales del Artículo */}
              {quantitativeBars.length > 0 && (
                <div
                  className={`p-4 rounded-2xl border ${
                    isDark ? 'bg-[#101c2a] border-slate-800' : 'bg-white border-slate-200 shadow-2xs'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <BarChart3 size={15} className="text-ocnos-cyan" />
                      <h4 className={`font-serif font-bold text-sm ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                        Indicadores Cuantitativos Extraídos del Artículo
                      </h4>
                    </div>
                    <span className="text-[10px] font-sans uppercase tracking-wider text-emerald-600 dark:text-emerald-400 font-bold">
                      Datos verificados del estudio
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {quantitativeBars.map((bar, idx) => (
                      <div key={`qbar-${idx}`} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-sans gap-2">
                          <span className="font-semibold truncate">{bar.label}</span>
                          <span className="font-extrabold text-ocnos-cyan-dark dark:text-ocnos-cyan shrink-0">
                            {bar.displayValue}
                          </span>
                        </div>
                        <div className={`w-full h-2.5 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#01b4bc] to-[#fa8925]"
                            style={{ width: `${Math.min(100, bar.value)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tarjetas agrupadas por fase IMRyD */}
              {phaseDistribution
                .filter((p) => !activePhaseFilter || p.phase === activePhaseFilter)
                .map(({ phase, meta }) => {
                  const phaseNodes = nodePositions.filter((n) => n.phase === phase);
                  return (
                    <div key={`sec-${phase}`} className="space-y-2.5">
                      <div className="flex items-center gap-2 border-b pb-1.5" style={{ borderColor: isDark ? meta.borderDark : meta.borderLight }}>
                        <span
                          className="w-6 h-6 rounded-lg flex items-center justify-center text-white"
                          style={{ backgroundColor: meta.color }}
                        >
                          {getPhaseIcon(phase, 13)}
                        </span>
                        <h4 className={`font-serif font-bold text-base ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                          {meta.label}
                        </h4>
                        <span className="text-xs font-sans opacity-60">({phaseNodes.length})</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {phaseNodes.map((node) => {
                          const isSel = selectedNodeId === node.id;
                          return (
                            <div
                              key={node.id}
                              onClick={() => handleSelectNode(node.id)}
                              className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex flex-col justify-between ${
                                isSel
                                  ? 'ring-2 ring-ocnos-cyan border-ocnos-cyan shadow-md'
                                  : isDark
                                  ? 'bg-[#101c2a] border-slate-800 hover:border-slate-600'
                                  : 'bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
                              }`}
                            >
                              <div>
                                <h5 className={`font-serif font-bold text-sm leading-snug mb-1.5 ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                                  {node.label}
                                </h5>
                                <p className={`text-xs font-sans leading-relaxed line-clamp-3 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                                  {node.descripcion}
                                </p>
                              </div>
                              {(node.metrics.length > 0 || node.citations.length > 0) && (
                                <div className="flex flex-wrap gap-1 mt-2.5 pt-2 border-t border-slate-200/50 dark:border-slate-800">
                                  {node.metrics.slice(0, 2).map((m, mi) => (
                                    <span
                                      key={mi}
                                      className="px-2 py-0.5 rounded-md text-[10px] font-bold"
                                      style={{
                                        backgroundColor: isDark ? meta.bgDark : meta.bgLight,
                                        color: isDark ? meta.textDark : meta.textLight,
                                      }}
                                    >
                                      {m.raw}
                                    </span>
                                  ))}
                                  {node.citations.length > 0 && (
                                    <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                                      {node.citations.length} cita{node.citations.length > 1 ? 's' : ''}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* 4. INSPECTOR LATERAL FIEL AL ARTÍCULO (CON PESTAÑA DE GRÁFICOS)   */}
        {/* ================================================================= */}
        <AnimatePresence>
          {isPanelOpen && selectedNode && (
            <motion.aside
              initial={{ x: '100%', opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className={`w-full sm:w-[370px] md:w-[410px] shrink-0 border-l shadow-2xl backdrop-blur-xl flex flex-col justify-between overflow-hidden z-20 ${
                isDark
                  ? 'bg-[#0f1a27]/98 border-slate-800 text-slate-100'
                  : 'bg-white/98 border-slate-200 text-slate-800'
              }`}
            >
              {/* Cabecera del Inspector */}
              <div
                className={`p-3.5 border-b shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-sans font-extrabold uppercase tracking-wider text-white"
                        style={{ backgroundColor: selectedNode.phaseColor }}
                      >
                        {getPhaseIcon(selectedNode.phase, 10)}
                        <span>{PHASE_META[selectedNode.phase].label}</span>
                      </span>
                      <span className="text-[10px] font-sans text-slate-400 font-semibold">
                        {selectedNode.degree} {selectedNode.degree === 1 ? 'vínculo' : 'vínculos'}
                      </span>
                    </div>
                    <h4
                      className={`font-serif text-base font-bold leading-snug ${
                        isDark ? 'text-white' : 'text-[#183446]'
                      }`}
                    >
                      {selectedNode.label}
                    </h4>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {layoutMode !== 'analytics' && (
                      <button
                        onClick={() => focusOnNode(selectedNode.id)}
                        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                          isDark
                            ? 'text-slate-400 hover:text-ocnos-cyan hover:bg-slate-800'
                            : 'text-slate-500 hover:text-ocnos-cyan-dark hover:bg-slate-100'
                        }`}
                        title="Centrar concepto en el mapa"
                      >
                        <Focus size={14} />
                      </button>
                    )}
                    <button
                      onClick={() => setIsPanelOpen(false)}
                      className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                        isDark
                          ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                          : 'text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                      }`}
                      title="Ocultar panel lateral"
                    >
                      <PanelRightClose size={14} />
                    </button>
                  </div>
                </div>

                {/* Pestañas internas del inspector: Concepto vs Gráficos del estudio */}
                <div className={`grid grid-cols-2 gap-1 p-0.5 rounded-xl ${isDark ? 'bg-slate-900' : 'bg-slate-100'}`}>
                  <button
                    onClick={() => setInspectorTab('concept')}
                    className={`py-1 rounded-lg text-[11px] font-sans font-bold transition-all cursor-pointer ${
                      inspectorTab === 'concept'
                        ? isDark
                          ? 'bg-slate-800 text-white shadow-xs'
                          : 'bg-white text-[#183446] shadow-2xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Ficha del Concepto
                  </button>
                  <button
                    onClick={() => setInspectorTab('charts')}
                    className={`py-1 rounded-lg text-[11px] font-sans font-bold transition-all cursor-pointer ${
                      inspectorTab === 'charts'
                        ? isDark
                          ? 'bg-slate-800 text-white shadow-xs'
                          : 'bg-white text-[#183446] shadow-2xs'
                        : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Gráficos del Estudio
                  </button>
                </div>
              </div>

              {/* Cuerpo scrolleable */}
              <div className="flex-1 p-3.5 overflow-y-auto space-y-3.5 min-h-0 scrollbar-thin">
                {inspectorTab === 'concept' ? (
                  <>
                    {/* 1. Síntesis Fiel del Artículo */}
                    <div
                      className={`p-3.5 rounded-xl border ${
                        isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-[#fbf9f5] border-slate-200/80'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`flex items-center gap-1.5 text-[11px] font-sans font-bold uppercase tracking-wider ${
                            isDark ? 'text-ocnos-cyan' : 'text-ocnos-cyan-dark'
                          }`}
                        >
                          <BookOpen size={12} />
                          <span>Contenido fiel del artículo</span>
                        </span>
                      </div>
                      <p className={`text-xs font-sans leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                        {selectedNode.descripcion || descripcion}
                      </p>
                    </div>

                    {/* 2. Datos y Métricas Extraídos del Propio Concepto */}
                    {selectedNode.metrics.length > 0 && (
                      <div>
                        <span className={`text-[10.5px] font-sans font-bold uppercase tracking-wider block mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          Datos y Métricas Verificados
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedNode.metrics.map((m, idx) => (
                            <span
                              key={`m-${idx}`}
                              className="px-2.5 py-1 rounded-lg text-xs font-sans font-bold border"
                              style={{
                                backgroundColor: isDark
                                  ? PHASE_META[selectedNode.phase].bgDark
                                  : PHASE_META[selectedNode.phase].bgLight,
                                color: isDark
                                  ? PHASE_META[selectedNode.phase].textDark
                                  : PHASE_META[selectedNode.phase].textLight,
                                borderColor: isDark
                                  ? PHASE_META[selectedNode.phase].borderDark
                                  : PHASE_META[selectedNode.phase].borderLight,
                              }}
                            >
                              {m.raw}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 3. Referencias Bibliográficas Citadas en Este Concepto */}
                    {selectedNode.citations.length > 0 && (
                      <div>
                        <span className={`text-[10.5px] font-sans font-bold uppercase tracking-wider flex items-center gap-1 mb-1.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          <Quote size={11} />
                          <span>Referencias citadas en este nodo</span>
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedNode.citations.map((cit, idx) => (
                            <span
                              key={`cit-${idx}`}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-sans font-medium border ${
                                isDark
                                  ? 'bg-slate-900 border-slate-700 text-slate-300'
                                  : 'bg-slate-50 border-slate-200 text-slate-700'
                              }`}
                            >
                              {cit}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 4. Evidencia Cruzada de los Bloques IMRyD del Artículo */}
                    {supportingEvidence.length > 0 && (
                      <div className="space-y-2">
                        <span className={`text-[10.5px] font-sans font-bold uppercase tracking-wider block ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          Respaldo en el cuerpo del artículo
                        </span>
                        {supportingEvidence.map((ev, idx) => (
                          <div
                            key={`ev-${idx}`}
                            className={`p-3 rounded-xl border-l-3 text-xs font-sans ${
                              isDark
                                ? 'bg-slate-900/50 border-slate-700 text-slate-300'
                                : 'bg-slate-50 border-slate-300 text-slate-700'
                            }`}
                            style={{ borderLeftColor: selectedNode.phaseColor }}
                          >
                            <div className="text-[10px] font-bold uppercase tracking-wider opacity-70 mb-0.5">
                              {ev.section} · {ev.title}
                            </div>
                            <p className="leading-relaxed">{ev.text}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 5. Conexiones Relacionales */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className={`text-[11px] font-sans font-bold uppercase tracking-wider ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          Conexiones ({getNodeConnections(selectedNode.id).all.length})
                        </span>
                        {layoutMode !== 'analytics' && (
                          <button
                            onClick={() => setIsolateMode(!isolateMode)}
                            className={`text-[10.5px] font-sans font-bold px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                              isolateMode
                                ? 'bg-ocnos-coral-dark text-white'
                                : 'text-ocnos-cyan-dark dark:text-ocnos-cyan hover:bg-ocnos-cyan/10'
                            }`}
                          >
                            {isolateMode ? 'Mostrar toda la red' : 'Aislar vecindario'}
                          </button>
                        )}
                      </div>

                      {getNodeConnections(selectedNode.id).outgoing.length > 0 && (
                        <div className="space-y-1.5 mb-2.5">
                          <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <ArrowUpRight size={12} />
                            <span>Deriva / Conduce hacia</span>
                          </span>
                          {getNodeConnections(selectedNode.id).outgoing.map((conn, idx) => (
                            <button
                              key={`out-${idx}`}
                              onClick={() => conn.target && focusOnNode(conn.target.id)}
                              className={`w-full text-left p-2 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer group ${
                                isDark
                                  ? 'bg-slate-900/50 border-slate-800 hover:border-ocnos-cyan'
                                  : 'bg-white border-slate-200 hover:border-ocnos-cyan shadow-2xs'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="text-[10.5px] font-sans italic text-slate-400 block truncate">
                                  {conn.label}
                                </span>
                                <span className={`text-xs font-serif font-bold truncate block ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                                  {conn.target?.label}
                                </span>
                              </div>
                              <ArrowRight size={12} className="text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}

                      {getNodeConnections(selectedNode.id).incoming.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 flex items-center gap-1">
                            <ArrowDownLeft size={12} />
                            <span>Se fundamenta en</span>
                          </span>
                          {getNodeConnections(selectedNode.id).incoming.map((conn, idx) => (
                            <button
                              key={`in-${idx}`}
                              onClick={() => conn.target && focusOnNode(conn.target.id)}
                              className={`w-full text-left p-2 rounded-xl border transition-all flex items-center justify-between gap-2 cursor-pointer group ${
                                isDark
                                  ? 'bg-slate-900/50 border-slate-800 hover:border-ocnos-cyan'
                                  : 'bg-white border-slate-200 hover:border-ocnos-cyan shadow-2xs'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="text-[10.5px] font-sans italic text-slate-400 block truncate">
                                  {conn.label}
                                </span>
                                <span className={`text-xs font-serif font-bold truncate block ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                                  {conn.target?.label}
                                </span>
                              </div>
                              <ArrowRight size={12} className="text-slate-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* Pestaña de Gráficos Compactos dentro del Inspector */
                  <div className="space-y-4">
                    <div>
                      <h5 className="text-[11px] font-sans font-bold uppercase tracking-wider opacity-70 mb-2">
                        Peso por Fase IMRyD
                      </h5>
                      <div className="space-y-2">
                        {phaseDistribution.map(({ phase, meta, count, pct }) => (
                          <div key={`ic-${phase}`} className="space-y-1">
                            <div className="flex justify-between text-xs font-sans">
                              <span className="font-semibold">{meta.label}</span>
                              <span className="font-bold opacity-80">
                                {count} ({pct}%)
                              </span>
                            </div>
                            <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${pct}%`, backgroundColor: meta.color }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {quantitativeBars.length > 0 && (
                      <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800">
                        <h5 className="text-[11px] font-sans font-bold uppercase tracking-wider opacity-70 mb-2">
                          Cifras Empíricas del Artículo
                        </h5>
                        <div className="space-y-2">
                          {quantitativeBars.map((b, idx) => (
                            <div key={`iq-${idx}`} className="space-y-1">
                              <div className="flex justify-between text-xs font-sans gap-2">
                                <span className="truncate font-medium">{b.label}</span>
                                <span className="font-extrabold text-ocnos-cyan-dark dark:text-ocnos-cyan shrink-0">
                                  {b.displayValue}
                                </span>
                              </div>
                              <div className={`w-full h-2 rounded-full overflow-hidden ${isDark ? 'bg-slate-800' : 'bg-slate-100'}`}>
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-[#01b4bc] to-[#fa8925]"
                                  style={{ width: `${Math.min(100, b.value)}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800">
                      <h5 className="text-[11px] font-sans font-bold uppercase tracking-wider opacity-70 mb-2">
                        Conceptos Más Conectados
                      </h5>
                      <div className="space-y-2">
                        {topCentralNodes.slice(0, 5).map((n) => (
                          <button
                            key={`itop-${n.id}`}
                            onClick={() => focusOnNode(n.id)}
                            className="w-full text-left flex items-center justify-between text-xs font-sans p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800/70 cursor-pointer"
                          >
                            <span className="truncate font-semibold">{n.label}</span>
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white shrink-0 ml-2"
                              style={{ backgroundColor: n.phaseColor }}
                            >
                              {n.degree}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Pie del Inspector */}
              <div
                className={`p-3 border-t flex items-center justify-between gap-2 shrink-0 ${
                  isDark ? 'border-slate-800 bg-slate-900/60' : 'border-slate-200 bg-slate-50/80'
                }`}
              >
                <button
                  onClick={() => handleCopyConcept(selectedNode)}
                  className={`text-xs font-sans font-semibold px-2.5 py-1.5 rounded-xl border flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isDark
                      ? 'bg-slate-800 border-slate-700 text-slate-200 hover:text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:text-slate-900 shadow-2xs'
                  }`}
                >
                  {copiedLink ? <Check size={13} className="text-emerald-500" /> : <Share2 size={13} />}
                  <span>{copiedLink ? 'Copiado' : 'Copiar cita'}</span>
                </button>

                <button
                  onClick={handleStartTour}
                  className="px-3.5 py-1.5 bg-[#183446] hover:bg-[#1f4259] text-white rounded-xl text-xs font-sans font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                >
                  <span>Siguiente concepto</span>
                  <ArrowRight size={12} />
                </button>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* ================================================================= */}
        {/* 5. MODAL DE FICHA BIBLIOGRÁFICA                                   */}
        {/* ================================================================= */}
        <AnimatePresence>
          {showMetaModal && (
            <div
              className="absolute inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={() => setShowMetaModal(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.18 }}
                onClick={(e) => e.stopPropagation()}
                className={`max-w-lg w-full rounded-3xl p-6 shadow-2xl border ${
                  isDark
                    ? 'bg-[#101b27] border-slate-800 text-slate-100'
                    : 'bg-white border-slate-200 text-slate-800'
                }`}
              >
                <div className={`flex items-center justify-between pb-3 mb-4 border-b ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
                  <div className="flex items-center gap-2">
                    <FileText size={18} className="text-ocnos-coral" />
                    <h3 className={`font-serif font-bold text-lg ${isDark ? 'text-white' : 'text-[#183446]'}`}>
                      Ficha Bibliográfica y Alcance del Mapa
                    </h3>
                  </div>
                  <button
                    onClick={() => setShowMetaModal(false)}
                    className="p-1 rounded-lg cursor-pointer opacity-70 hover:opacity-100"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="space-y-3 text-xs sm:text-sm font-sans">
                  <p className={`text-xs leading-relaxed p-3 rounded-xl ${isDark ? 'bg-slate-900/70 text-slate-300' : 'bg-slate-50 text-slate-600'}`}>
                    {descripcion}
                  </p>
                  {contextData?.authors && (
                    <div className="flex justify-between py-1.5 border-b border-dashed border-slate-200 dark:border-slate-800 gap-4">
                      <strong className="text-slate-500">Autoría:</strong>
                      <span className="text-right font-medium">{contextData.authors}</span>
                    </div>
                  )}
                  <div className="flex justify-between py-1.5 border-b border-dashed border-slate-200 dark:border-slate-800">
                    <strong className="text-slate-500">Publicación:</strong>
                    <span>{contextData?.metadata?.journal || 'Revista Ocnos'} ({contextData?.metadata?.year || ''})</span>
                  </div>
                  {contextData?.metadata?.doi && (
                    <div className="flex justify-between items-center py-1.5 border-b border-dashed border-slate-200 dark:border-slate-800">
                      <strong className="text-slate-500">DOI:</strong>
                      <a
                        href={`https://doi.org/${contextData.metadata.doi}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-ocnos-cyan-dark dark:text-ocnos-cyan font-bold hover:underline flex items-center gap-1"
                      >
                        <span>{contextData.metadata.doi}</span>
                        <ExternalLink size={12} />
                      </a>
                    </div>
                  )}
                  <div className="flex justify-between py-1.5">
                    <strong className="text-slate-500">Estructura verificada:</strong>
                    <span className="font-semibold">
                      {nodePositions.length} conceptos · {aristas.length} relaciones · {phaseDistribution.length} fases IMRyD
                    </span>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                  <button
                    onClick={() => setShowMetaModal(false)}
                    className="px-5 py-2 bg-[#183446] text-white rounded-xl text-xs font-sans font-bold hover:opacity-90 cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
