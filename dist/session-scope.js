export function isAutomationSessionID(sessionID) {
    return typeof sessionID === 'string' && /^ses_aut_/i.test(sessionID.trim());
}
function asRecord(value) {
    return value && typeof value === 'object'
        ? value
        : null;
}
function unwrapSessionInfo(value) {
    const record = asRecord(value);
    if (!record)
        return null;
    const data = asRecord(record.data);
    if (data)
        return data;
    const info = asRecord(record.info);
    if (info)
        return info;
    return record;
}
export function classifySessionScope(value) {
    const session = unwrapSessionInfo(value);
    const id = session?.id ?? session?.sessionID;
    if (!session || typeof id !== 'string' || !id) {
        return 'unknown';
    }
    if (isAutomationSessionID(id)) {
        return 'automation';
    }
    const parentID = session.parentID ?? session.parentId;
    if (typeof parentID === 'string') {
        if (isAutomationSessionID(parentID))
            return 'automation';
        return parentID.trim() ? 'child' : 'root';
    }
    if (parentID === undefined || parentID === null) {
        return 'root';
    }
    return 'unknown';
}
export function isRootSessionInfo(value) {
    return classifySessionScope(value) === 'root';
}
export function isEligibleSessionScope(scope, includeSubagents = false) {
    if (scope === 'root')
        return true;
    if (includeSubagents && scope === 'child')
        return true;
    return false;
}
export function isEligibleSessionInfo(value, includeSubagents = false) {
    return isEligibleSessionScope(classifySessionScope(value), includeSubagents);
}
const MAX_ANCESTOR_DEPTH = 8;
/**
 * Like `classifySessionScope`, but a child is only a child once its ancestors up to the root
 * are known not to be automation runs.
 */
export async function resolveSessionLineage(value, getSession) {
    const scope = classifySessionScope(value);
    if (scope !== 'child')
        return scope;
    let session = unwrapSessionInfo(value);
    const seen = new Set();
    for (let depth = 0; depth < MAX_ANCESTOR_DEPTH; depth++) {
        const id = session.id ?? session.sessionID;
        const parentID = String(session.parentID ?? session.parentId);
        // A session naming itself as parent has no further ancestors to inspect.
        if (parentID === id)
            return 'child';
        if (seen.has(parentID))
            return 'unknown';
        seen.add(id);
        let parent;
        try {
            parent = await getSession(parentID);
        }
        catch {
            return 'unknown';
        }
        const parentScope = classifySessionScope(parent);
        if (parentScope === 'root')
            return 'child';
        if (parentScope !== 'child')
            return parentScope;
        session = unwrapSessionInfo(parent);
    }
    return 'unknown';
}
export async function resolveV2SessionScope(sessionApi, sessionID) {
    if (!sessionID)
        return 'unknown';
    const api = asRecord(sessionApi);
    const get = api?.get;
    if (typeof get !== 'function')
        return 'unknown';
    try {
        const response = await get.call(api, { sessionID });
        return classifySessionScope(response);
    }
    catch {
        return 'unknown';
    }
}
