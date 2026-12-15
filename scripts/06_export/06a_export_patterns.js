// https://code.earthengine.google.com/bb19882200406d659728552fbf04bf60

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

var lakeZone = ee.Image(1).clip(lakePoly).unmask(0)
  .focalMax({radius: 90, units: 'meters'}).selfMask().clip(aoi);
Map.addLayer(lakeZone, {palette: ['ffd27f']}, 'Lake zone (outline + 90 m)', false);

var S2  = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED');
var CSP = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
var QA_BAND = 'cs_cdf';
var CLEAR_THRESHOLD = 0.60;

function loadS2(start, end, region) {
  return S2.filterBounds(region)
    .filterDate(start, end)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70))
    .linkCollection(CSP, [QA_BAND])
    .map(function (img) {
      var clear = img.select(QA_BAND).gte(CLEAR_THRESHOLD);
      var sr = img.select(['B2', 'B3', 'B4', 'B5', 'B8', 'B11'])
                  .multiply(0.0001);
      return ee.Image(sr.updateMask(clear)
               .copyProperties(img, ['system:time_start']));
    });
}

function addIndices(img) {
  var ndwi  = img.normalizedDifference(['B3', 'B8']).rename('NDWI');
  var mndwi = img.normalizedDifference(['B3', 'B11']).rename('MNDWI');
  return img.addBands([ndwi, mndwi]);
}

var START = '2023-05-15', END = '2023-06-30';
var col = loadS2(START, END, aoi);
print('Images for the mask:', col.size());
var water = addIndices(col.median()).select('MNDWI').gt(0)
  .updateMask(lakeZone).rename('water');

var WATER_THRESHOLD = 0.0;
var MIN_COVERAGE = 0.95;
var FIRST = ee.Date('2023-01-01');
var N_MONTHS = 12;
var BANDS = ['B2', 'B3', 'B4', 'B5', 'B8', 'B11'];

var EMPTY = ee.Image.constant([0, 0, 0, 0, 0, 0]).rename(BANDS).updateMask(0);

var pa = ee.Image.pixelArea();
var zoneArea = pa.updateMask(lakeZone).reduceRegion({
  reducer: ee.Reducer.sum(), geometry: aoi, scale: 20, maxPixels: 1e10
}).get('area');

var series = ee.FeatureCollection(ee.List.sequence(0, N_MONTHS - 1).map(function (m) {
  var start = FIRST.advance(m, 'month');
  var end = start.advance(1, 'month');
  var col = loadS2(start, end, aoi);
  var n = col.size();
  var comp = ee.Image(ee.Algorithms.If(n.gt(0), col.median(), EMPTY));
  var idx = comp.normalizedDifference(['B3', 'B11']);
  var valid = idx.unmask(-2).gt(-2);
  var water = idx.gt(WATER_THRESHOLD);
  var s = ee.Image.cat([
      pa.updateMask(water).rename('water_m2'),
      pa.updateMask(valid).rename('valid_m2')
    ]).updateMask(lakeZone)
    .reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi,
                   scale: 20, maxPixels: 1e10});
  var km2 = ee.Number(s.get('water_m2')).divide(1e6);
  return ee.Feature(null, {
    month: start.format('YYYY-MM'),
    n_images: n,
    water_km2: km2,
    water_ha: km2.multiply(100),
    coverage: ee.Number(s.get('valid_m2')).divide(zoneArea),
    'system:time_start': start.millis()
  });
}));

Export.table.toDrive({
  collection: series,
  description: 'lake_area_timeseries_2023',
  folder: 'GEE_workshop',
  fileFormat: 'CSV',
  selectors: ['month', 'n_images', 'water_km2', 'water_ha', 'coverage']
});

Export.image.toDrive({
  image: water.unmask(255).toByte().clip(aoi),
  description: 'lake_watermask_10m_2023',
  folder: 'GEE_workshop',
  region: aoi,
  scale: 10,
  crs: 'EPSG:32610',
  maxPixels: 1e10,
  fileFormat: 'GeoTIFF'
});

Export.image.toAsset({
  image: water.toByte(),
  description: 'lake_watermask_asset_2023',
  assetId: 'projects/YOUR_PROJECT/assets/lake_watermask_2023',
  region: aoi, scale: 10, crs: 'EPSG:32610', maxPixels: 1e10
});
