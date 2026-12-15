// https://code.earthengine.google.com/37fa71721241de64909288afba2916ae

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

var srtm = ee.Image('USGS/SRTMGL1_003').select('elevation');
var cop  = ee.ImageCollection('COPERNICUS/DEM/GLO30').select('DEM')
             .filterBounds(aoi).mosaic(); 

var perm = ee.Image('JRC/GSW1_4/GlobalSurfaceWater').select('occurrence').gte(90).selfMask();

var stats = ee.Image.cat([srtm.rename('srtm_m'), cop.rename('copdem_m')])
  .updateMask(perm)
  .reduceRegion({
    reducer: ee.Reducer.mean().combine(ee.Reducer.stdDev(), '', true)
               .combine(ee.Reducer.minMax(), '', true),
    geometry: aoi, scale: 30, maxPixels: 1e10});
print('DEM values inside permanent water:', stats);

print(ui.Chart.image.histogram({image: cop.updateMask(perm), region: aoi, scale: 30})
  .setOptions({title: 'Copernicus DEM inside permanent water (m)'}));

Map.centerObject(aoi, 10);
Map.addLayer(cop, {min: 150, max: 900, palette: ['313695', 'ffffbf', 'a50026']}, 'Copernicus DEM', false);

var globathy = ee.Image('projects/sat-io/open-datasets/GLOBathy/GLOBathy_bathymetry');
Map.addLayer(globathy.clip(aoi), {min: 0, max: 200,
  palette: ['c6dbef', '6baed6', '2171b5', '08306b']}, 'GLOBathy depth (m), modelled');
print('GLOBathy max in AOI (m):', globathy.reduceRegion({
  reducer: ee.Reducer.max(), geometry: aoi, scale: 30, maxPixels: 1e10}));
