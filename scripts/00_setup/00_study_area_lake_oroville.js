// https://code.earthengine.google.com/1436fcf5bd947124f337da4b23accdbf

var aoi = ee.Geometry.Polygon([[
  [-121.505, 39.515], [-121.470, 39.505], [-121.420, 39.505],
  [-121.220, 39.600], [-121.220, 39.880], [-121.680, 39.880],
  [-121.680, 39.620], [-121.550, 39.570], [-121.505, 39.515]
]]);

var LAKE_POINT = ee.Geometry.Point([-121.4686, 39.5663]);
Map.centerObject(aoi, 10);
Map.addLayer(aoi, {color: 'red'}, 'AOI', true, 0.25);
Map.addLayer(LAKE_POINT, {color: 'yellow'}, 'Lake point');
