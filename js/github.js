// La seule connexion vers l'extérieur : l'API GitHub, pour enregistrer un fichier chiffré
// dans la branche « data » du dépôt Gamelle. La branche « gh-pages » (l'appli) n'est jamais touchée,
// donc aucune sauvegarde ne relance la publication du site.

export class GitHubError extends Error {
  constructor(status, detail) {
    super(`GitHub ${status}`);
    this.status = status;
    this.detail = detail;
  }
}

export class GitHub {
  constructor({ token, owner, repo, branch }) {
    this.token = token;
    this.branch = branch;
    this.base = `https://api.github.com/repos/${owner}/${repo}`;
  }

  async req(method, path, body, accept = 'application/vnd.github+json') {
    const headers = { Accept: accept, Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28' };
    if (body) headers['Content-Type'] = 'application/json';
    let res;
    try {
      res = await fetch(this.base + path, {
        method, headers, cache: 'no-store', referrerPolicy: 'no-referrer',
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new GitHubError(0, 'network');
    }
    if (!res.ok) {
      let detail = '';
      try { detail = await res.text(); } catch (e) { /* rien */ }
      throw new GitHubError(res.status, detail);
    }
    if (accept.includes('raw')) return res.text();
    return res.status === 204 ? null : res.json();
  }

  // Vérifie que la clé est valable et voit le dépôt.
  async check() {
    await this.req('GET', '');
  }

  // { text, sha } du fichier, ou null s'il n'existe pas encore (ni la branche).
  async readFile(path) {
    let meta;
    try {
      meta = await this.req('GET', `/contents/${path}?ref=${this.branch}`);
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
    let text = meta.content ? atob(meta.content.replace(/\s/g, '')) : '';
    if (!text) text = await this.req('GET', `/contents/${path}?ref=${this.branch}`, null, 'application/vnd.github.raw+json');
    return { text, sha: meta.sha };
  }

  // Écrit le fichier. sha = version lue juste avant (sinon GitHub refuse avec 409 : quelqu'un a écrit entre-temps).
  // Crée la branche si elle n'existe pas encore. Renvoie la nouvelle version (sha).
  async writeFile(path, text, sha, message = 'Sauvegarde') {
    const body = { message, content: btoa(text), branch: this.branch };
    if (sha) body.sha = sha;
    try {
      const r = await this.req('PUT', `/contents/${path}`, body);
      return r.content.sha;
    } catch (e) {
      if (e.status === 404 && !sha) return this.createBranchWith(path, text, message);
      if (e.status === 422 && /sha/i.test(e.detail || '')) throw new GitHubError(409, 'moved');
      throw e;
    }
  }

  // Première sauvegarde : une branche « data » toute neuve, sans le code de l'appli.
  async createBranchWith(path, text, message) {
    const tree = await this.req('POST', '/git/trees', { tree: [{ path, mode: '100644', type: 'blob', content: text }] });
    const commit = await this.req('POST', '/git/commits', { message, tree: tree.sha, parents: [] });
    try {
      await this.req('POST', '/git/refs', { ref: `refs/heads/${this.branch}`, sha: commit.sha });
    } catch (e) {
      if (e.status === 422) throw new GitHubError(409, 'exists');
      throw e;
    }
    const entry = (tree.tree || []).find((t) => t.path === path);
    return entry ? entry.sha : null;
  }
}
