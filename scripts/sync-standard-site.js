#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

/**
 * Parse an AT-URI (at://did/collection/rkey) into its components.
 */
function parseAtUri(uri) {
  const match = String(uri || '').match(/^at:\/\/([^/]+)\/([^/]+)\/([^/]+)$/);
  if (!match) {
    throw new Error(`Invalid AT-URI: ${uri}`);
  }
  return {
    repo: match[1],
    collection: match[2],
    rkey: match[3],
  };
}

/**
 * Compare desired record fields against an existing remote record value.
 */
function recordsDiffer(desired, remote) {
  if (!remote || typeof remote !== 'object') {
    return true;
  }
  const keys = Object.keys(desired);
  for (const key of keys) {
    if (JSON.stringify(desired[key]) !== JSON.stringify(remote[key])) {
      return true;
    }
  }
  return false;
}

/**
 * Resolve whether a blob needs uploading and return the blob reference to embed
 * in the record. Reuses the remote blob ref if size and mimeType still match.
 */
async function resolveBlobRef({ client, remoteBlob, assetMeta, repoRoot, dryRun }) {
  if (
    remoteBlob &&
    remoteBlob.$type === 'blob' &&
    remoteBlob.size === assetMeta.size &&
    remoteBlob.mimeType === assetMeta.mimeType
  ) {
    return { blobRef: remoteBlob, uploaded: false };
  }

  if (dryRun) {
    return {
      blobRef: {
        $type: 'blob',
        mimeType: assetMeta.mimeType,
        size: assetMeta.size,
        ref: { $link: `dry-run-${assetMeta.sha256.slice(0, 12)}` },
      },
      uploaded: true,
    };
  }

  const bytes = fs.readFileSync(path.resolve(repoRoot, assetMeta.path));
  const uploaded = await client.uploadBlob(bytes, assetMeta.mimeType);
  return { blobRef: uploaded, uploaded: true };
}

/**
 * Synchronize site.standard.publication and site.standard.document records
 * against an ATProto PDS client. Supports dryRun mode for offline inspection.
 */
async function syncStandardSite({ manifest, client, dryRun = false, repoRoot = process.cwd() }) {
  const pubParsed = parseAtUri(manifest.publication.uri);
  const remotePubRes = await client.getRecord({
    repo: pubParsed.repo,
    collection: pubParsed.collection,
    rkey: pubParsed.rkey,
  });
  const remotePub = remotePubRes && remotePubRes.value ? remotePubRes.value : null;

  const iconRes = await resolveBlobRef({
    client,
    remoteBlob: remotePub && remotePub.icon,
    assetMeta: manifest.publication.blobs.icon,
    repoRoot,
    dryRun,
  });

  const desiredPub = {
    ...manifest.publication.record,
    icon: iconRes.blobRef,
  };

  let pubAction = 'unchanged';
  if (!remotePub) {
    pubAction = 'create';
  } else if (recordsDiffer(desiredPub, remotePub)) {
    pubAction = 'update';
  }

  if (!dryRun && pubAction !== 'unchanged') {
    await client.putRecord({
      repo: pubParsed.repo,
      collection: pubParsed.collection,
      rkey: pubParsed.rkey,
      record: desiredPub,
    });
  }

  const docResults = [];
  for (const doc of manifest.documents) {
    const collection = 'site.standard.document';
    const remoteDocRes = await client.getRecord({
      repo: pubParsed.repo,
      collection,
      rkey: doc.rkey,
    });
    const remoteDoc = remoteDocRes && remoteDocRes.value ? remoteDocRes.value : null;

    const coverRes = await resolveBlobRef({
      client,
      remoteBlob: remoteDoc && remoteDoc.coverImage,
      assetMeta: doc.blobs.coverImage,
      repoRoot,
      dryRun,
    });

    const desiredDoc = {
      ...doc.record,
      coverImage: coverRes.blobRef,
    };

    let action = 'unchanged';
    if (!remoteDoc) {
      action = 'create';
    } else if (recordsDiffer(desiredDoc, remoteDoc)) {
      action = 'update';
    }

    if (!dryRun && action !== 'unchanged') {
      await client.putRecord({
        repo: pubParsed.repo,
        collection,
        rkey: doc.rkey,
        record: desiredDoc,
      });
    }

    docResults.push({
      rkey: doc.rkey,
      path: doc.record.path,
      action,
      uploadBlob: coverRes.uploaded,
    });
  }

  return {
    publication: {
      uri: manifest.publication.uri,
      action: pubAction,
      uploadBlob: iconRes.uploaded,
    },
    documents: docResults,
  };
}

/**
 * Create a minimal ATProto XRPC client backed by global fetch().
 */
function createAtprotoClient({ serviceUrl, identifier, password, fetchImpl = fetch }) {
  const base = String(serviceUrl || '').replace(/\/+$/, '');
  let accessJwt = null;

  async function ensureSession() {
    if (accessJwt) return accessJwt;
    if (!identifier || !password) {
      throw new Error('ATPROTO_IDENTIFIER and ATPROTO_APP_PASSWORD are required for authenticated PDS writes');
    }
    const res = await fetchImpl(`${base}/xrpc/com.atproto.server.createSession`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    if (!res.ok) {
      throw new Error(`createSession failed: ${res.status} ${await res.text()}`);
    }
    const data = await res.json();
    accessJwt = data.accessJwt;
    return accessJwt;
  }

  return {
    async getRecord({ repo, collection, rkey }) {
      const url = new URL(`${base}/xrpc/com.atproto.repo.getRecord`);
      url.searchParams.set('repo', repo);
      url.searchParams.set('collection', collection);
      url.searchParams.set('rkey', rkey);
      const res = await fetchImpl(url.toString());
      if (res.status === 400 || res.status === 404) {
        return null;
      }
      if (!res.ok) {
        throw new Error(`getRecord failed: ${res.status} ${await res.text()}`);
      }
      return res.json();
    },

    async uploadBlob(bytes, mimeType) {
      const token = await ensureSession();
      const res = await fetchImpl(`${base}/xrpc/com.atproto.repo.uploadBlob`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': mimeType,
        },
        body: bytes,
      });
      if (!res.ok) {
        throw new Error(`uploadBlob failed: ${res.status} ${await res.text()}`);
      }
      const data = await res.json();
      return data.blob;
    },

    async putRecord({ repo, collection, rkey, record }) {
      const token = await ensureSession();
      const res = await fetchImpl(`${base}/xrpc/com.atproto.repo.putRecord`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ repo, collection, rkey, record }),
      });
      if (!res.ok) {
        throw new Error(`putRecord failed: ${res.status} ${await res.text()}`);
      }
      return res.json();
    },
  };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const manifestIdx = args.indexOf('--manifest');
  const manifestPath =
    manifestIdx >= 0 && args[manifestIdx + 1]
      ? path.resolve(args[manifestIdx + 1])
      : path.resolve(process.cwd(), '.cache/standard-site-manifest.json');

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const serviceUrl = process.env.ATPROTO_PDS_URL;
  const identifier = process.env.ATPROTO_IDENTIFIER;
  const password = process.env.ATPROTO_APP_PASSWORD;

  if (!dryRun && (!serviceUrl || !identifier || !password)) {
    console.log('Skipping Standard.site PDS sync: ATPROTO_PDS_URL, ATPROTO_IDENTIFIER, or ATPROTO_APP_PASSWORD is not set.');
    return;
  }

  const client = serviceUrl
    ? createAtprotoClient({ serviceUrl, identifier, password })
    : {
        async getRecord() {
          return null;
        },
      };

  const summary = await syncStandardSite({
    manifest,
    client,
    dryRun,
    repoRoot: process.cwd(),
  });

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  parseAtUri,
  recordsDiffer,
  syncStandardSite,
  createAtprotoClient,
};
