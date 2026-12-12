import Papa from 'papaparse';

export type Vec3 = [number, number, number];
export type Machine = { id: string; name: string; modelUrl: string; status: 'active' | 'draft'; contractUrl?: string };
export type Part = { machineId: string; id: string; name: string; description: string; group: string; detachable: boolean; parentId?: string; assemblyOrder?: number; explode: Vec3; rotates: boolean };
export type Catalog = { machines: Machine[]; parts: Part[] };
export type ModelContract = { cameraPosition: Vec3; cameraTarget: Vec3; flowPath: Vec3[]; rotationAxis: Vec3 };

const object = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value)) ? value as Record<string, unknown> : {};
const str = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const bool = (value: unknown) => value === true || str(value).toLowerCase() === 'true' || str(value) === '1';
const number = (value: unknown) => typeof value === 'number' ? value : str(value) ? Number(str(value)) : NaN;
const idPattern = /^[a-z][a-z0-9_]*$/;
const assetPattern = /^\/models\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(glb|json)$/;

function vec(value: unknown): Vec3 | undefined {
 const coords = Array.isArray(value) ? value.map(number) : str(value).split(',').map(number);
 return coords.length === 3 && coords.every(Number.isFinite) ? coords as Vec3 : undefined;
}

export function validateCatalog(value: unknown): Catalog {
 const root = object(value);
 if (!Array.isArray(root.machines) || !Array.isArray(root.parts)) throw new Error('Catalog requires machine and part lists.');
 const machineIds = new Set<string>(), partIds = new Set<string>(), slots = new Set<string>();
 const machines = root.machines.map(entry => {
  const row = object(entry), id = str(row.id || row.machine_id), name = str(row.name || row.title_en);
  const modelUrl = str(row.modelUrl || row.model_url), contractUrl = str(row.contractUrl || row.contract_url);
  const status = str(row.status);
  if (!idPattern.test(id) || machineIds.has(id) || !name || ((status === 'active' || modelUrl) && (!assetPattern.test(modelUrl) || !modelUrl.endsWith('.glb'))) || (contractUrl && (!assetPattern.test(contractUrl) || !contractUrl.endsWith('.json'))) || (status !== 'active' && status !== 'draft')) throw new Error(`Invalid machine row: ${id || '(missing id)'}.`);
  machineIds.add(id);
  // Existing public Sheets can keep their v1 URL; only this exact stock model is migrated.
  const stockModel = modelUrl==='/models/centrifugal-pump-v1.glb' || modelUrl==='/models/centrifugal-pump-v2.glb';
  const stockContract = !contractUrl || contractUrl==='/models/pump-contract.json' || contractUrl==='/models/pump-contract-v2.json';
  if(id==='centrifugal_pump' && stockModel && stockContract)
   return {id,name,modelUrl:'/models/centrifugal-pump-v2.glb',status,contractUrl:'/models/pump-contract-v2.json'} as Machine;
  return {id, name, modelUrl, status, contractUrl: contractUrl || undefined} as Machine;
 });
 const parts = root.parts.map(entry => {
  const row = object(entry), machineId = str(row.machineId || row.machine_id), id = str(row.id || row.part_id);
  const name = str(row.name || row.term), description = str(row.description || row.short_description), group = str(row.group) || 'Components';
  const parentId = str(row.parentId || row.parent_id) || undefined;
  const assemblyOrder = number(row.assemblyOrder ?? row.assembly_order);
  const detachable = bool(row.detachable);
  const key = `${machineId}:${id}`;
  const explodeFields = [row.explode_x, row.explode_y, row.explode_z];
  const providedExplode = row.explode ?? row.explode_vec ?? (explodeFields.some(v => str(v) || typeof v === 'number') ? explodeFields : undefined);
  const explode = providedExplode === undefined ? [0,0,0] as Vec3 : vec(providedExplode);
  if (!machineIds.has(machineId) || !/^part_[a-z0-9_]+$/.test(id) || partIds.has(key) || !name || !description || !explode || (detachable && (!Number.isInteger(assemblyOrder) || assemblyOrder < 1))) throw new Error(`Invalid part row: ${key}.`);
  if (detachable) {
   const slot = `${machineId}:${assemblyOrder}`;
   if (slots.has(slot)) throw new Error(`Duplicate assembly order: ${slot}.`);
   slots.add(slot);
  }
  partIds.add(key);
  return {machineId,id,name,description,group,parentId,detachable,assemblyOrder: detachable ? assemblyOrder : undefined,explode,rotates:bool(row.rotates) || row.sim_type === 'rotate'};
 });
 for (const part of parts) {
  if (part.parentId && (part.parentId === part.id || !partIds.has(`${part.machineId}:${part.parentId}`))) throw new Error(`Invalid parent for ${part.id}.`);
  const visited = new Set([part.id]);
  for (let parent = part.parentId; parent;) {
   if (visited.has(parent)) throw new Error(`Circular part parent: ${part.id}.`);
   visited.add(parent);
   parent = parts.find(p => p.machineId === part.machineId && p.id === parent)?.parentId;
  }
 }
 const active = machines.filter(machine => machine.status === 'active');
 if (!active.length || active.some(machine => !parts.some(part => part.machineId === machine.id))) throw new Error('Each active model needs parts.');
 return {machines,parts};
}

export function readCsv(text: string) {
 const parsed = Papa.parse<Record<string, string>>(text, {header: true, skipEmptyLines: 'greedy', transformHeader: header => header.trim()});
 if (parsed.errors.length) throw new Error('Published catalog CSV is invalid.');
 return parsed.data;
}

function publicSheetUrl(input: string) {
 const url = new URL(input);
 if (url.protocol !== 'https:' || url.hostname !== 'docs.google.com' || !/^\/spreadsheets\/d\/(?:e\/)?[a-zA-Z0-9_-]+\/(pub|export)$/.test(url.pathname) || url.username || url.password) throw new Error('Catalog must use a published Google Sheets CSV URL.');
 return url;
}

async function fetchText(url: string | URL, signal: AbortSignal) {
 const response = await fetch(url, {signal, credentials:'omit'});
 if (!response.ok) throw new Error(`Unable to load catalog (${response.status}).`);
 return response.text();
}

type CatalogSource = 'sheet' | 'bundled';
type LoadedCatalog = Catalog & { source: CatalogSource };

export async function loadCatalog(machinesUrl?: string, partsUrl?: string, onProvisional?: (catalog: LoadedCatalog) => void): Promise<LoadedCatalog> {
 const fetchBundled = async ():Promise<LoadedCatalog> => {
  const json = await fetchText('/data/catalog.json',AbortSignal.timeout(5000));
  return {...validateCatalog(JSON.parse(json)),source:'bundled'};
 };
 if (machinesUrl && partsUrl) {
  // Show the local catalog while Google resolves its public CSV redirects.
  // Keep reading both CSVs in parallel, even after the viewer is usable.
  let liveSettled = false;
  const bundled = onProvisional ? fetchBundled() : undefined;
  if (bundled) void bundled.then(data=>{if(!liveSettled)onProvisional?.(data)}).catch(()=>{});
  const deadline = AbortSignal.timeout(15000);
  try {
   const [machines,parts] = await Promise.all([fetchText(publicSheetUrl(machinesUrl),deadline),fetchText(publicSheetUrl(partsUrl),deadline)]);
   return {...validateCatalog({machines: readCsv(machines), parts: readCsv(parts)}),source:'sheet'};
  } catch {
   return bundled ?? fetchBundled();
  } finally {
   liveSettled = true;
  }
 }
 return fetchBundled();
}

export function parseContract(value: unknown): ModelContract {
 const raw = object(value);
 const cameraPosition = vec(raw.cameraPosition ?? raw.camera), cameraTarget = vec(raw.cameraTarget ?? raw.target);
 const flowRaw = raw.flowPath ?? raw.flow;
 const flowPath = Array.isArray(flowRaw) ? flowRaw.map(vec) : [];
 const rotationAxis = vec(raw.rotationAxis) ?? [0,0,1];
 if (!cameraPosition || !cameraTarget || !Math.hypot(...rotationAxis) || !flowPath.every(Boolean) || (flowPath.length !== 0 && flowPath.length < 4)) throw new Error('Invalid model contract.');
 return {cameraPosition,cameraTarget,flowPath:flowPath as Vec3[],rotationAxis};
}
