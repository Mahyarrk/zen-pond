// SPDX-License-Identifier: MIT
// ADR-001 C-040 — articulated koi mesh, tail bend, LOD triangle budgets.
// Scaffold stub.
export interface KoiMeshOptions {
  triangleBudget: 4000 | 2000 | 1000;
}

export function createKoiMesh(_options: KoiMeshOptions): unknown {
  throw new Error('scaffold stub: render koi ticket implements this (C-040, C-102)');
}
