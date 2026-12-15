// https://code.earthengine.google.com/df8bf34d3bb9c606b73625615a11ac7a

var LAKE_POINT = ee.Geometry.Point([-121.4686, 39.5663]);
var SEARCH_RADIUS_M = 35000;

var searchBox = LAKE_POINT.buffer(SEARCH_RADIUS_M).bounds();
var everWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
  .select('max_extent').eq(1).selfMask();
var lakePoly = everWater.reduceToVectors({
    geometry: searchBox, scale: 30, geometryType: 'polygon',
    eightConnected: true, maxPixels: 1e10
  })
  .filterBounds(LAKE_POINT)
  .geometry();
var aoi = lakePoly.bounds().buffer(1000).bounds();

Map.centerObject(aoi);
Map.addLayer(aoi, {color: 'red'}, 'AOI (lake bounds + 1 km)', true, 0.2);
Map.addLayer(lakePoly, {color: '00ffff'}, 'Lake outline (JRC max extent)');
Map.addLayer(LAKE_POINT, {color: 'yellow'}, 'Lake point');

print('Lake outline area (km2):', lakePoly.area(30).divide(1e6));
