// https://code.earthengine.google.com/6976764e781dc4f4ed0a953687b66f31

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

var START = '2023-05-15';
var END   = '2023-06-30';
var INDEX = 'NDWI';
var WATER_THRESHOLD = 0.0;

var col = loadS2(START, END, aoi);

col.size().evaluate(function (n) {
  print('Sentinel-2 images found:', n);
  if (n === 0) {
    print('No images: widen the date range or relax the cloud filter.');
    return;
  }
  analyse(col);
});

function analyse(col) {
  var comp = addIndices(col.median()).clip(aoi);
  Map.addLayer(comp, {bands: ['B4', 'B3', 'B2'], min: 0, max: 0.25}, 'Median composite');
  Map.addLayer(comp.select(INDEX),
    {min: -0.6, max: 0.6, palette: ['8c510a', 'f6e8c3', 'c7eae5', '01665e']}, INDEX, false);

  var water = comp.select(INDEX).gt(WATER_THRESHOLD).updateMask(lakeZone);
  Map.addLayer(water.selfMask(), {palette: ['1f78b4']},
    'Water (' + INDEX + ' > ' + WATER_THRESHOLD + ')');

  var pa = ee.Image.pixelArea();
  var valid = comp.select(INDEX).unmask(-2).gt(-2);
  var s = ee.Image.cat([
      pa.updateMask(water).rename('water_m2'),
      pa.updateMask(valid).rename('valid_m2'),
      pa.rename('zone_m2')
    ]).updateMask(lakeZone)
    .reduceRegion({reducer: ee.Reducer.sum(), geometry: aoi,
                   scale: 10, maxPixels: 1e10});
  var m2 = ee.Number(s.get('water_m2'));
  print('Water area', ee.Dictionary({
    period: START + ' to ' + END, index: INDEX, threshold: WATER_THRESHOLD,
    area_m2: m2, area_ha: m2.divide(1e4), area_km2: m2.divide(1e6),
    cloud_free_fraction: ee.Number(s.get('valid_m2')).divide(s.get('zone_m2'))
  }));

  var thresholds = ee.List([-0.2, -0.1, 0.0, 0.1, 0.2, 0.3]);
  var sens = ee.FeatureCollection(thresholds.map(function (t) {
    var w = comp.select(INDEX).gt(ee.Number(t)).updateMask(lakeZone);
    var a = pa.updateMask(w).reduceRegion({reducer: ee.Reducer.sum(),
              geometry: aoi, scale: 20, maxPixels: 1e10}).get('area');
    return ee.Feature(null, {threshold: t, area_km2: ee.Number(a).divide(1e6)});
  }));
  print(ui.Chart.feature.byFeature(sens, 'threshold', 'area_km2')
    .setOptions({title: 'Water area vs ' + INDEX + ' threshold',
                 hAxis: {title: 'threshold'}, vAxis: {title: 'km2'}}));

  Export.image.toDrive({
    image: water.unmask(255).toByte().clip(aoi),
    description: 'Oroville_watermask_' + START,
    folder: 'GEE_workshop',
    region: aoi, scale: 10, crs: 'EPSG:32610',
    maxPixels: 1e10, fileFormat: 'GeoTIFF'
  });
}
