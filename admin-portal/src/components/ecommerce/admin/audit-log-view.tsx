"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ScrollText, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 200; // max rows per page (bounded take)

type AuditEntry = {
  id: number;
  action: string;
  entity: string;
  entityId: string | null;
  details: string | null;
  createdAt: string;
  admin: { id: string; name: string; email: string };
};

type Facet = { value: string; count: number };

type ListResponse = {
  entries: AuditEntry[];
  total: number;
  hasMore: boolean;
  actions: Facet[];
  entities: Facet[];
  admins: { id: string; name: string; email: string }[];
};

/** Badge colour by action family (create / update / delete / auth / other). */
function actionFamily(action: string): { label: string; className: string } {
  const className = action.endsWith(".create")
    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
    : action.endsWith(".delete")
      ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
      : action.endsWith(".update") || action.endsWith(".restock")
        ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
        : action.startsWith("admin.")
          ? "border border-input bg-background text-foreground"
          : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300";
  return { label: action, className };
}

function ActionBadge({ action }: { action: string }) {
  const { label, className } = actionFamily(action);
  return (
    <Badge variant="secondary" className={cn("shrink-0 font-mono text-[11px] font-medium", className)}>
      {label}
    </Badge>
  );
}

export function AdminAuditLogView() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);
  const [facets, setFacets] = useState<{ actions: Facet[]; entities: Facet[]; admins: ListResponse["admins"] } | null>(null);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const skipRef = useRef(0);

  const [action, setAction] = useState("all");
  const [entity, setEntity] = useState("all");
  const [adminId, setAdminId] = useState("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Debounced free-text search (details / entityId)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const params = new URLSearchParams({ take: String(PAGE_SIZE) });
    if (action !== "all") params.set("action", action);
    if (entity !== "all") params.set("entity", entity);
    if (adminId !== "all") params.set("adminId", adminId);
    if (debouncedSearch) params.set("search", debouncedSearch);

    api<ListResponse>(`/admin/audit-logs?${params}`)
      .then((res) => {
        setEntries(res.entries);
        setTotal(res.total);
        setHasMore(res.hasMore);
        skipRef.current = res.entries.length;
        setFacets({ actions: res.actions, entities: res.entities, admins: res.admins });
      })
      .catch(() => setEntries([]));
  }, [action, entity, adminId, debouncedSearch]);

  function loadMore() {
    setLoadingMore(true);
    const params = new URLSearchParams({ take: String(PAGE_SIZE), skip: String(skipRef.current) });
    if (action !== "all") params.set("action", action);
    if (entity !== "all") params.set("entity", entity);
    if (adminId !== "all") params.set("adminId", adminId);
    if (debouncedSearch) params.set("search", debouncedSearch);

    api<ListResponse>(`/admin/audit-logs?${params}`)
      .then((res) => {
        setEntries((prev) => [...(prev ?? []), ...res.entries]);
        skipRef.current += res.entries.length;
        setHasMore(res.hasMore);
        setLoadingMore(false);
      })
      .catch(() => setLoadingMore(false));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">Audit Log</h1>
        {facets && <span className="text-sm text-muted-foreground">({total} entries)</span>}
        <p className="hidden text-sm text-muted-foreground sm:block">Every admin action, newest first</p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-40 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search details or entity id…"
            className="pl-9"
            aria-label="Search audit entries"
          />
        </div>
        <Select value={action} onValueChange={setAction}>
          <SelectTrigger className="w-44" aria-label="Filter by action"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All actions</SelectItem>
            {facets?.actions.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {f.value} ({f.count})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={entity} onValueChange={setEntity}>
          <SelectTrigger className="w-40" aria-label="Filter by entity"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All entities</SelectItem>
            {facets?.entities.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {f.value} ({f.count})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={adminId} onValueChange={setAdminId}>
          <SelectTrigger className="w-44" aria-label="Filter by admin"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All admins</SelectItem>
            {facets?.admins.map((a) => (
              <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {!entries ? (
        <Card><CardContent className="space-y-2 p-4">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-12" />)}
        </CardContent></Card>
      ) : entries.length === 0 ? (
        <Card><CardContent className="flex flex-col items-center justify-center gap-2 p-12 text-center text-muted-foreground">
          <ScrollText className="h-10 w-10 opacity-40" />
          <p>No audit entries yet</p>
          <p className="text-xs">Admin activity will appear here as soon as admins make changes.</p>
        </CardContent></Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="hidden md:block">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-36">Time</TableHead>
                    <TableHead>Admin</TableHead>
                    <TableHead className="w-36">Action</TableHead>
                    <TableHead className="w-28">Entity</TableHead>
                    <TableHead className="w-28">Entity ID</TableHead>
                    <TableHead>Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</TableCell>
                      <TableCell>
                        <p className="text-sm font-medium leading-tight">{e.admin.name}</p>
                        <p className="text-xs text-muted-foreground">{e.admin.email}</p>
                      </TableCell>
                      <TableCell><ActionBadge action={e.action} /></TableCell>
                      <TableCell className="text-sm">{e.entity}</TableCell>
                      <TableCell className="max-w-28 truncate font-mono text-[11px] text-muted-foreground" title={e.entityId ?? undefined}>
                        {e.entityId ?? "—"}
                      </TableCell>
                      <TableCell className="max-w-72 truncate text-sm" title={e.details ?? undefined}>{e.details ?? "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          {/* Mobile cards */}
          <div className="space-y-3 md:hidden">
            {entries.map((e) => (
              <Card key={e.id}>
                <CardContent className="space-y-1.5 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <ActionBadge action={e.action} />
                    <span className="text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</span>
                  </div>
                  <p className="text-sm font-medium">{e.admin.name} <span className="font-normal text-muted-foreground">· {e.admin.email}</span></p>
                  <p className="text-xs text-muted-foreground">
                    {e.entity}{e.entityId ? ` · ${e.entityId}` : ""}
                  </p>
                  {e.details && <p className="text-sm leading-snug">{e.details}</p>}
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="flex items-center justify-center gap-2">
            {hasMore ? (
              <Button variant="outline" onClick={loadMore} disabled={loadingMore} className="gap-1.5">
                {loadingMore ? "Loading…" : <><ChevronDown className="h-4 w-4" /> Load more</>}
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">No more entries</p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
