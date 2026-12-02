/**
 * Binary STL export of all visible aircraft solid meshes (merged).
 */

import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

/**
 * Export all visible solid meshes under rootGroup into a single binary STL download.
 * @param {THREE.Object3D} rootGroup
 * @param {string} [filename='aircraft.stl']
 */
export function exportAircraftBinaryStl(rootGroup, filename = 'aircraft.stl') {
  const exportGroup = new THREE.Group();
  rootGroup.updateMatrixWorld(true);

  rootGroup.traverse((obj) => {
    if (!obj.isMesh || obj.userData.isEdgeOverlay) return;
    // Check ancestor visibility
    let cur = obj;
    while (cur) {
      if (!cur.visible) return;
      cur = cur.parent;
    }
    const clonedGeo = obj.geometry.clone();
    clonedGeo.applyMatrix4(obj.matrixWorld);
    const tempMesh = new THREE.Mesh(clonedGeo);
    exportGroup.add(tempMesh);
  });

  const exporter = new STLExporter();
  const dataView = exporter.parse(exportGroup, { binary: true });

  // Dispose temporary cloned geometries
  exportGroup.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
  });

  const blob = new Blob([dataView], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
