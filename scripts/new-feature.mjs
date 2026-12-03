import { format, resolveConfig } from 'prettier';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
const name = process.argv[2];
if (!name || !/^[A-Z][a-zA-Z0-9]{1,40}$/.test(name)) throw new Error('Usage: pnpm new:feature PascalCaseName');
const kebab = name.replace(/[A-Z]/g, (letter, i) => (i ? '-' : '') + letter.toLowerCase());
const camel = name[0].toLowerCase() + name.slice(1),
  event = name + 'Event',
  kind = kebab + '.event.v1';
const base = 'src/modules/' + kebab;
const files = new Map([
  [
    'entity-specs/' + kebab + '.entity.ts',
    `import { defineEntity } from '../tooling/entity';
export default defineEntity({ name: '${event}', module: '${kebab}', table: '${kebab.replaceAll('-', '_')}_events',
  exportName: '${camel}Events', behavior: 'append-only', idField: 'operationId',
  fields: { text: { type: 'string' }, recordedAt: { type: 'integer' } } });`,
  ],
  [
    base + '/domain/' + name + 'Policy.ts',
    `import { failure, success } from '../../../shared/domain/Result';
export function ${camel}Policy(text: string) {
  const value = text.trim();
  return value.length > 0 && value.length <= 500 ? success(value) : failure('invalid-entry' as const);
}`,
  ],
  [
    base + '/domain/errors.ts',
    `export type ${name}Error = 'invalid-entry' | 'id-reused' | 'read-only' | 'storage-unavailable';`,
  ],
  [
    base + '/application/ports/' + name + 'Repository.ts',
    `import type { WindowedList } from '../../../../shared/domain/paging';
import type { Result } from '../../../../shared/domain/Result';
import type { ${name}Error } from '../../domain/errors';
export interface ${name}Item { readonly operationId: string; readonly text: string; readonly pending: boolean }
export interface ${name}State { readonly pending: number; readonly status: string }
export interface ${name}Repository {
  observeItems(pageSize?: number): WindowedList<${name}Item>;
  snapshot(): ${name}State; subscribe(listener: () => void): () => void;
  append(text: string, operationId: string): Promise<Result<void, ${name}Error>>; close(): void;
}`,
  ],
  [
    base + '/application/use-cases/Append' + name + '.ts',
    `import { ${camel}Policy } from '../../domain/${name}Policy';
import type { ${name}Repository } from '../ports/${name}Repository';
export async function append${name}(repository: ${name}Repository, text: string, operationId: string) {
  const decision = ${camel}Policy(text); if (!decision.ok) return decision;
  return repository.append(decision.value, operationId);
}`,
  ],
  [
    base + '/data/local/' + name + 'LocalStore.ts',
    `import { OutboxStore } from '../../../../shared/data/sync/OutboxStore';
import { and, eq, sql } from 'drizzle-orm';
import type { LocalDatabase } from '../../../../shared/data/database/types';
import { outbox, syncMetadata } from '../../../../shared/data/sync/outbox.schema';
import { ${camel}Events } from './${event}.schema.generated';
import type { ${event} } from '../../domain/${event}.generated';
const featureId='${kebab}', operationKind='${kind}';
export class ${name}LocalStore {
  readonly listeners=new Set<() => void>();
  constructor(readonly db: LocalDatabase, readonly tenantId: string) {}
  initialize(verifiedAt: number) { this.db.insert(syncMetadata).values({ tenantId:this.tenantId,featureId,verifiedAt,lastSeenAt:verifiedAt }).onConflictDoNothing().run(); }
  changed() { for(const listener of this.listeners) listener(); }
  rows(limit: number) { return this.db.select().from(${camel}Events).where(eq(${camel}Events.tenantId,this.tenantId)).orderBy(${camel}Events.recordedAt, ${camel}Events.operationId).limit(limit).all(); }
  status() { return this.db.select().from(syncMetadata).where(and(eq(syncMetadata.tenantId,this.tenantId),eq(syncMetadata.featureId,featureId))).get()?.status ?? 'offline'; }
  append(operation: ${event}) {
    const result = this.db.transaction(tx => {
    const existing = tx.select().from(${camel}Events).where(and(eq(${camel}Events.tenantId, this.tenantId), eq(${camel}Events.operationId, operation.operationId))).get();
    if (existing) return existing.actorId === operation.actorId && existing.text === operation.text ? 'duplicate' as const : 'id-reused' as const;
    tx.update(syncMetadata).set({enqueueSequence:sql\`${'${syncMetadata.enqueueSequence}'} + 1\`}).where(and(eq(syncMetadata.tenantId,this.tenantId),eq(syncMetadata.featureId,featureId))).run();
    tx.insert(${camel}Events).values({...operation,state:'pending'}).run();
    tx.insert(outbox).values({tenantId:this.tenantId,operationId:operation.operationId,actorId:operation.actorId,payload:JSON.stringify(operation),state:'pending',kind:operationKind,
      sequence:sql\`(select enqueue_sequence from sync_metadata where tenant_id=${'${this.tenantId}'} and feature_id=${'${featureId}'})\`}).run();
    return 'recorded' as const;
  });
    if (result === 'recorded') this.changed();
    return result;
  }
  setStatus(status:string) { this.db.update(syncMetadata).set({status}).where(and(eq(syncMetadata.tenantId,this.tenantId),eq(syncMetadata.featureId,featureId))).run(); this.changed(); }
  count() { return new OutboxStore(this.db, this.tenantId).count(operationKind, 'pending'); }
}`,
  ],
  [
    base + '/data/remote/Remote' + name + 'Source.ts',
    `import type { Result } from '../../../../shared/domain/Result';
import type { ${event} } from '../../domain/${event}.generated';
export interface Remote${name}Source { push(operation: ${event}): Promise<Result<void,'unavailable'|'rejected'|'access-denied'|'session-expired'>> }`,
  ],
  [
    base + '/data/remote/InMemory' + name + 'Source.ts',
    `import { success } from '../../../../shared/domain/Result';
import type { Remote${name}Source } from './Remote${name}Source';
export class InMemory${name}Source implements Remote${name}Source {
  readonly operations:string[]=[];
  push(operation: Parameters<Remote${name}Source['push']>[0]) { if(!this.operations.includes(operation.operationId))this.operations.push(operation.operationId); return Promise.resolve(success(undefined)); }
}`,
  ],
  [
    base + '/data/OfflineFirst' + name + 'Repository.ts',
    `import { createWindowedList } from '../../../shared/data/paging/createWindowedList';
import { failure, success } from '../../../shared/domain/Result';
import type { AccessStateReader } from '../../../shared/domain/AccessState';
import type { PrincipalInput } from '../../../shared/domain/Principal';
import type { ${name}Item, ${name}Repository, ${name}State } from '../application/ports/${name}Repository';
import type { ${name}LocalStore } from './local/${name}LocalStore';
import { reportError } from '../../../shared/data/reportError';
export class OfflineFirst${name}Repository implements ${name}Repository {
  private locked=false; private readonly listeners=new Set<() => void>(); private readonly release:()=>void; private current:${name}State;
  constructor(private readonly store:${name}LocalStore,private readonly principal:PrincipalInput,private readonly makeId:()=>string,private readonly runtime:{now?:()=>number;requestSync?:()=>void;accessState?:AccessStateReader}={}) {
    this.current=this.read();const changed=()=>{this.current=this.read();for(const listener of this.listeners)listener();};store.listeners.add(changed);const unsubscribeAccess=runtime.accessState?.subscribe(changed)??(()=>{});this.release=()=>{store.listeners.delete(changed);unsubscribeAccess();};
  }
  observeItems(pageSize = 50) {
    return createWindowedList<${name}Item>({ pageSize, getKey: item => item.operationId, queryWindow: limit => this.store.rows(limit).map(row => ({ operationId: row.operationId, text: row.text, pending: row.state === 'pending' })), subscribeTable: notify => this.subscribe(notify) });
  }
  private read():${name}State{return{pending:this.store.count(),status:this.runtime.accessState?.getSnapshot().status==='active'?this.store.status():this.runtime.accessState?.getSnapshot().status??this.store.status()};}
  snapshot(){return this.current;}
  subscribe(listener:()=>void){this.listeners.add(listener);return()=>{this.listeners.delete(listener);};}
  append(text: string, operationId: string) {
    if (this.locked || (this.runtime.accessState && this.runtime.accessState.getSnapshot().status !== 'active')) return Promise.resolve(failure('read-only' as const));
    try {
      const result = this.store.append({
        tenantId: this.principal.tenantId, actorId: this.principal.userId,
        operationId, text, recordedAt: (this.runtime.now ?? Date.now)(),
      });
      if (result === 'id-reused') return Promise.resolve(failure('id-reused' as const));
      if (result === 'duplicate') return Promise.resolve(success(undefined));
    } catch {
      return Promise.resolve(failure('storage-unavailable' as const));
    }
    try {
      this.runtime.requestSync?.();
    } catch {
      reportError('${kebab}.repository', 'sync-request-failed');
    }
    return Promise.resolve(success(undefined));
  }
  close(){this.locked=true;this.release();this.listeners.clear();}
}`,
  ],
  [
    base + '/data/sync/' + name + 'SyncEngine.ts',
    `import { and, eq } from 'drizzle-orm';
import { OutboxStore } from '../../../../shared/data/sync/OutboxStore';
import { OutboxSyncRunner } from '../../../../shared/data/sync/OutboxSyncRunner';
import type { OutboxUploadOutcome } from '../../../../shared/domain/OutboxOutcome';
import type { AccessStateReporter } from '../../../../shared/domain/AccessState';
import { ${camel}Events } from '../local/${event}.schema.generated';
import type { ${event} } from '../../domain/${event}.generated';
import type { ${name}LocalStore } from '../local/${name}LocalStore';
import type { Remote${name}Source } from '../remote/Remote${name}Source';
const operationKind = '${kind}';
function decode(payload: string): ${event} {
  const value = JSON.parse(payload) as Partial<${event}>;
  if (typeof value.operationId !== 'string' || typeof value.tenantId !== 'string' ||
      typeof value.actorId !== 'string' || typeof value.text !== 'string' || typeof value.recordedAt !== 'number')
    throw new Error('Invalid ${event} payload');
  return value as ${event};
}
export class ${name}SyncEngine {
  private running: Promise<void> | null = null;
  private readonly runner: OutboxSyncRunner;
  constructor(private readonly store: ${name}LocalStore, private readonly source: Remote${name}Source, private readonly accessState?: AccessStateReporter) {
    this.runner = new OutboxSyncRunner(store.db, store.tenantId, new OutboxStore(store.db, store.tenantId), () => store.changed());
  }
  synchronize() {
    this.running ??= this.perform().finally(() => { this.running = null; });
    return this.running;
  }
  private async perform() {
    this.store.setStatus('syncing');
    const result = await this.runner.drain({
      kind: operationKind,
      decode,
      upload: async (operation): Promise<OutboxUploadOutcome<void>> => {
        const response = await this.source.push(operation);
        if (response.ok) return { type: 'accepted', receipt: response.value };
        if (response.error === 'rejected') return { type: 'durably_rejected', code: response.error, reason: response.error };
        if (response.error === 'session-expired') this.accessState?.report({ status: 'reauth_required', reason: response.error });
        if (response.error === 'access-denied') this.accessState?.report({ status: 'revoked', reason: response.error });
        if (response.error === 'access-denied') return { type: 'access_denied', code: response.error, reason: response.error };
        if (response.error === 'session-expired') return { type: 'access_denied', code: response.error, reason: response.error };
        return { type: 'retryable_failure', code: response.error, reason: response.error };
      },
      accepted: (transaction, operation) => {
        transaction.update(${camel}Events).set({ state: 'confirmed' }).where(and(eq(${camel}Events.tenantId, operation.tenantId), eq(${camel}Events.operationId, operation.operationId))).run();
      },
      rejected: (transaction, operation) => {
        transaction.update(${camel}Events).set({ state: 'quarantined' }).where(and(eq(${camel}Events.tenantId, operation.tenantId), eq(${camel}Events.operationId, operation.operationId))).run();
      },
      shouldStop: () => this.accessState?.getSnapshot().status !== undefined && this.accessState.getSnapshot().status !== 'active',
    });
    if (result.type === 'drained') this.store.setStatus('online');
    else if (result.type === 'retryable_failure' || result.type === 'access_denied') this.store.setStatus(result.code);
  }
  async stop() { this.runner.stop(); await this.running; }
}
`,
  ],
  [
    base + '/presentation/use' + name + 'ViewModel.ts',
    `import { useCallback,useMemo,useState,useSyncExternalStore } from 'react';
import type { ${name}Repository } from '..';
import { append${name} } from '../application/use-cases/Append${name}';
export function use${name}ViewModel(repository:${name}Repository){const subscribe=useCallback((listener:()=>void)=>repository.subscribe(listener),[repository]);
  const snapshot=useCallback(()=>repository.snapshot(),[repository]);const state=useSyncExternalStore(subscribe,snapshot);const[error,setError]=useState('');
  const source = useMemo(() => repository.observeItems(), [repository]);
  const page = useSyncExternalStore(source.subscribe,source.getSnapshot);
  async function dispatch(intent:{type:'append';text:string;operationId:string}|{type:'load-more'}|{type:'retry'}){
    if(intent.type==='load-more'){source.loadMore();return false;}
    if(intent.type==='retry'){source.retry();return false;}
    const result=await append${name}(repository,intent.text,intent.operationId);setError(result.ok?'':result.error);return result.ok;}
  return{state,page,error,dispatch};}`,
  ],
  [
    base + '/presentation/' + name + 'Screen.tsx',
    `import { randomUUID } from 'expo-crypto';import { useState } from 'react';import { FlatList,TextInput } from 'react-native';
import type { ${name}Repository } from '..';import { use${name}ViewModel } from './use${name}ViewModel';
import { Action } from '../../../shared/ui/button';import { UIText, useTheme } from '../../../shared/ui/theme';
function ${name}ListItem({ item }: { item: { readonly text: string; readonly pending: boolean } }) {
  return <UIText>{item.text}{item.pending ? ' · pending' : ''}</UIText>;
}
export function ${name}Screen({repository,leave,switchWorkspace}:{repository:${name}Repository;leave:()=>void;switchWorkspace:()=>void}){const vm=use${name}ViewModel(repository);const theme=useTheme();const[text,setText]=useState('');return <FlatList data={vm.page.items} onEndReached={()=>void vm.dispatch({type:'load-more'})} keyExtractor={item=>item.operationId} keyboardShouldPersistTaps="handled" ListHeaderComponent={<>
  <UIText variant="heading">${name}</UIText><UIText tone="secondary">{vm.state.status} · {vm.state.pending} pending</UIText>
  <TextInput accessibilityLabel="Entry" placeholderTextColor={theme.colors.textSecondary} style={{backgroundColor:theme.colors.surface,color:theme.colors.text,borderColor:theme.colors.border,padding:theme.spacing.md,borderWidth:1,borderRadius:theme.spacing.sm}} value={text} onChangeText={setText}/>{vm.error&&<UIText tone="danger">{vm.error}</UIText>}
  <Action label="Add entry" run={()=>{const operationId=randomUUID();void vm.dispatch({type:'append',text,operationId}).then(ok=>{if(ok)setText('');});}}/>
  </>} renderItem={({item})=><${name}ListItem item={item}/>} ListFooterComponent={<>
  {vm.page.error && <Action label="Retry loading items" run={()=>void vm.dispatch({type:'retry'})}/>}
  <Action label="Change workspace"  run={switchWorkspace}/><Action label="Sign out" run={leave}/></>} />;}`,
  ],
  [
    base + '/index.ts',
    `export type { ${name}Repository,${name}State,${name}Item } from './application/ports/${name}Repository';
export { append${name} } from './application/use-cases/Append${name}';`,
  ],
  [base + '/ui.ts', `export { ${name}Screen } from './presentation/${name}Screen';`],
  [
    'src/composition-root/create' + name + 'Feature.tsx',
    `import { randomUUID } from 'expo-crypto';import type { FeatureFactory } from './features';import type { Remote${name}Source } from '../modules/${kebab}/data/remote/Remote${name}Source';
import { ${name}LocalStore } from '../modules/${kebab}/data/local/${name}LocalStore';import { OfflineFirst${name}Repository } from '../modules/${kebab}/data/OfflineFirst${name}Repository';
import { ${name}SyncEngine } from '../modules/${kebab}/data/sync/${name}SyncEngine';import { ${name}Screen } from '../modules/${kebab}/ui';
import { ${camel}Events } from '../modules/${kebab}/data/local/${event}.schema.generated';
export function create${name}Feature(source:Remote${name}Source):FeatureFactory{return{id:'${kebab}',title:'${name}',schema:{${camel}Events},open({database,principal,verifiedAt,requestSync,accessState}){
  const store=new ${name}LocalStore(database,principal.tenantId);store.initialize(verifiedAt);const repository=new OfflineFirst${name}Repository(store,principal,randomUUID,{requestSync,accessState});const engine=new ${name}SyncEngine(store,source,accessState);
  return{id:'${kebab}',title:'${name}',synchronize:async()=>{const access=accessState.getSnapshot().status;if(access==='reauth_required')return 'reauth_required';if(access==='revoked')return 'access_revoked';await engine.synchronize();return store.status()==='online'?'idle':'pending';},close:async()=>{repository.close();await engine.stop();},
    View:props=><${name}Screen repository={repository}{...props}/>};}};}`,
  ],
  [
    'src/composition-root/registrations/' + camel + '.ts',
    `import type { FeatureRegistration } from '../featureRegistration';import { create${name}Feature } from '../create${name}Feature';
import { InMemory${name}Source } from '../../modules/${kebab}/data/remote/InMemory${name}Source';
export const ${camel}Registration:FeatureRegistration={id:'${kebab}',preview:()=>create${name}Feature(new InMemory${name}Source()),
  supabase:()=>null}; // Add a reviewed remote adapter and migration before enabling this feature in Supabase builds.`,
  ],
  [
    'tests/contracts/' + kebab + 'Repository.contract.ts',
    `import type { ${name}Repository } from '../../${base}';
export function ${camel}RepositoryContract(open:()=>{repository:${name}Repository;close():void}){describe('${name} repository contract',()=>{let f:ReturnType<typeof open>;beforeEach(()=>{f=open();});afterEach(()=>{f.close();});
  it('commits before success and notifies observers',async()=>{const seen:number[]=[];const stop=f.repository.subscribe(()=>{seen.push(f.repository.snapshot().pending);});expect((await f.repository.append('entry','operation-1')).ok).toBe(true);stop();const source=f.repository.observeItems(1);
    const detach=source.subscribe(()=>{});
    try {
      await f.repository.append('another','operation-2');
      expect(source.getSnapshot().items).toHaveLength(1);
      expect(source.getSnapshot().hasMore).toBe(true);
      source.loadMore();
      expect(source.getSnapshot().items.map(row=>row.text)).toEqual(['entry','another']);
      expect(source.getSnapshot().hasMore).toBe(false);
    } finally { detach(); }
    expect(seen).toEqual([1]);});});}`,
  ],
  [
    'tests/unit/' + kebab + '.test.ts',
    `import { ${camel}Policy } from '../../${base}/domain/${name}Policy';
it('validates the generated feature boundary',()=>{expect(${camel}Policy('  value  ')).toEqual({ok:true,value:'value'});expect(${camel}Policy('')).toEqual({ok:false,error:'invalid-entry'});});`,
  ],
  [
    'tests/offline/' + kebab + '.test.ts',
    `import { openLocal } from '../support/database';
import { ${camel}RepositoryContract } from '../contracts/${kebab}Repository.contract';
import { ${name}LocalStore } from '../../${base}/data/local/${name}LocalStore';
import { OfflineFirst${name}Repository } from '../../${base}/data/OfflineFirst${name}Repository';
import { InMemory${name}Source } from '../../${base}/data/remote/InMemory${name}Source';
import { ${name}SyncEngine } from '../../${base}/data/sync/${name}SyncEngine';
const principal={userId:'user-a',tenantId:'tenant-a',role:'owner' as const};
${camel}RepositoryContract(()=>{const local=openLocal();const store=new ${name}LocalStore(local.database,principal.tenantId);store.initialize(Date.now());
  const repository=new OfflineFirst${name}Repository(store,principal,()=>crypto.randomUUID());return{repository,close(){repository.close();local.close();}};});
it('replays pending operations through the swappable remote source',async()=>{const local=openLocal();const store=new ${name}LocalStore(local.database,principal.tenantId);store.initialize(Date.now());
  const repository=new OfflineFirst${name}Repository(store,principal,()=>crypto.randomUUID());const source=new InMemory${name}Source();const engine=new ${name}SyncEngine(store,source);
  await repository.append('entry','operation-1');await engine.synchronize();expect(source.operations).toHaveLength(1);expect(repository.snapshot().pending).toBe(0);
  repository.close();await engine.stop();local.close();});
it('replays identical operation IDs and rejects IDs reused with different content', async () => {
  const local = openLocal();
  const store = new ${name}LocalStore(local.database, principal.tenantId);
  store.initialize(Date.now());
  const repository = new OfflineFirst${name}Repository(store, principal, () => crypto.randomUUID());
  try {
    expect(await repository.append('entry', 'operation-replay')).toEqual({ ok: true, value: undefined });
    expect(await repository.append('entry', 'operation-replay')).toEqual({ ok: true, value: undefined });
    expect(await repository.append('different', 'operation-replay')).toEqual({ ok: false, error: 'id-reused' });
    expect(store.count()).toBe(1);
    expect(store.rows(10).map((row) => row.text)).toEqual(['entry']);
  } finally {
    repository.close();
    local.close();
  }
});`,
  ],
]);
const registry = 'src/composition-root/featureRegistry.generated.ts';
if (existsSync(registry) && readFileSync(registry, 'utf8').includes(camel + 'Registration'))
  throw new Error('Already registered: ' + name);
const formatted = new Map();
for (const [path, content] of files)
  formatted.set(path, await format(content, { ...(await resolveConfig(path)), filepath: path }));
for (const [path, content] of formatted)
  if (existsSync(path) && readFileSync(path, 'utf8') !== content) throw new Error('Existing file differs: ' + path);
const existing = new Map([...formatted.keys()].filter(existsSync).map((path) => [path, readFileSync(path)]));
const generatedPaths = [
  registry,
  'src/composition-root/entitySchema.generated.ts',
  'entity-specs/schema.snapshot.json',
  'drizzle/migrations.generated.ts',
  'src/shared/data/database/migrations.generated.ts',
];
const migrationDirectory = 'drizzle';
const existingMigrationFiles = new Set(
  (await import('node:fs')).readdirSync(migrationDirectory).filter((file) => /^\d+_.*\.sql$/.test(file)),
);
for (const path of generatedPaths) if (existsSync(path)) existing.set(path, readFileSync(path));
try {
  for (const [path, content] of formatted)
    if (!existsSync(path)) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, content, { flag: 'wx' });
    }
  for (const args of [['--import', 'tsx', 'scripts/entities.ts'], ['scripts/feature-registry.mjs']]) {
    const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
    if (result.status !== 0) throw new Error('Generation step failed: ' + args.join(' '));
  }
} catch (error) {
  for (const path of formatted.keys()) if (!existing.has(path) && existsSync(path)) rmSync(path);
  for (const path of generatedPaths) {
    if (existing.has(path)) writeFileSync(path, existing.get(path));
    else if (existsSync(path)) rmSync(path);
  }
  for (const file of (await import('node:fs')).readdirSync(migrationDirectory))
    if (/^\d+_.*\.sql$/.test(file) && !existingMigrationFiles.has(file)) rmSync(migrationDirectory + '/' + file);
  throw error;
}
console.log(
  `Created ${name}. Preview uses its in-memory remote; Supabase registration stays disabled until its adapter and RLS migration are implemented.`,
);
