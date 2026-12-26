onmessage = async () => {
  const out = [];
  try {
    const root = await navigator.storage.getDirectory(); out.push('worker getDirectory ok');
    const f = await root.getFileHandle('probe', { create: true });
    const h = await f.createSyncAccessHandle(); out.push('createSyncAccessHandle ok'); h.close();
    out.push('locks ' + typeof navigator.locks, 'randomUUID ' + typeof crypto.randomUUID);
  } catch (e) { out.push('worker error ' + e.name + ': ' + e.message); }
  postMessage(out.join('; '));
};
