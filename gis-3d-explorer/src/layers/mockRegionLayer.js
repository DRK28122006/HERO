import * as Cesium from 'cesium';

// Clearly-labelled mock region (Aditya / Surampalem) for demo only.
// Every feature carries data_status:"mock", official:false.
let mockDataSource = null;

export async function createMockRegionLayer(viewer) {
  if (mockDataSource) return mockDataSource;
  mockDataSource = new Cesium.CustomDataSource('mock-aditya-surampalem');
  try {
    const base = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) ? import.meta.env.BASE_URL : '/gis-3d/';
    const res = await fetch(`${base}data/mock_aditya_surampalem_region.geojson`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const geojson = await res.json();
    for (const feature of geojson.features || []) {
      const props = feature.properties || {};
      const geom = feature.geometry || {};
      if (geom.type === 'Polygon') {
        const flat = geom.coordinates[0].flat();
        mockDataSource.entities.add({
          id: 'mock-region-boundary',
          name: props.name,
          polygon: {
            hierarchy: Cesium.Cartesian3.fromDegreesArray(flat),
            material: Cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.08),
            outline: true,
            outlineColor: Cesium.Color.fromCssColorString('#f59e0b'),
            outlineWidth: 2,
            classificationType: Cesium.ClassificationType.TERRAIN
          },
          properties: new Cesium.PropertyBag(props)
        });
      } else if (geom.type === 'Point') {
        mockDataSource.entities.add({
          name: props.name,
          position: Cesium.Cartesian3.fromDegrees(geom.coordinates[0], geom.coordinates[1], 25),
          point: {
            pixelSize: 12,
            color: Cesium.Color.fromCssColorString('#f59e0b'),
            outlineColor: Cesium.Color.WHITE,
            outlineWidth: 2,
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6000)
          },
          label: {
            text: `${props.name} (MOCK)`,
            font: 'bold 10px sans-serif',
            fillColor: Cesium.Color.WHITE,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE,
            outlineColor: Cesium.Color.BLACK,
            outlineWidth: 3,
            pixelOffset: new Cesium.Cartesian2(0, -16),
            distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 6000)
          },
          properties: new Cesium.PropertyBag(props)
        });
      } else if (geom.type === 'LineString') {
        mockDataSource.entities.add({
          name: props.name,
          polyline: {
            positions: Cesium.Cartesian3.fromDegreesArray(geom.coordinates.flat()),
            width: 4,
            material: Cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.9),
            clampToGround: true
          },
          properties: new Cesium.PropertyBag(props)
        });
      }
    }
  } catch (err) {
    console.warn('Mock region layer unavailable:', err.message);
  }
  mockDataSource.show = false;
  await viewer.dataSources.add(mockDataSource);
  return mockDataSource;
}

export function setMockRegionVisibility(visible) {
  if (mockDataSource) mockDataSource.show = visible;
}
