// https://code.earthengine.google.com/a3c99cf9e351f35d743199fedb1f8ec8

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

var START = '2023-07-01', END = '2023-07-31';
var col = loadS2(START, END, aoi);
print('Images:', col.size());
var comp = addIndices(col.median()).clip(aoi);

var openWater = comp.select('MNDWI').gt(0.2).updateMask(lakeZone).unmask(0)
  .focalMin({radius: 30, units: 'meters'}).selfMask();

var ndti = comp.normalizedDifference(['B4', 'B3']).rename('NDTI').updateMask(openWater);
var ndci = comp.normalizedDifference(['B5', 'B4']).rename('NDCI').updateMask(openWater);
Map.addLayer(ndti, {min: -0.3, max: 0.1,
  palette: ['0c2c84', '41b6c4', 'ffffcc', 'fd8d3c', '800026']}, 'NDTI (relative turbidity)');
Map.addLayer(ndci, {min: -0.2, max: 0.2,
  palette: ['2166ac', 'f7f7f7', '1a9850']}, 'NDCI (relative chl-a signal)', false);

print('NDTI / NDCI percentiles in open water:',
  ee.Image.cat([ndti, ndci]).reduceRegion({
    reducer: ee.Reducer.percentile([10, 50, 90]),
    geometry: aoi, scale: 20, maxPixels: 1e10}));

var months = ee.List.sequence(4, 10);
var ndciSeries = ee.FeatureCollection(months.map(function (m) {
  var s = ee.Date.fromYMD(2023, m, 1), e = s.advance(1, 'month');
  var c = loadS2(s, e, aoi);
  var img = ee.Image(ee.Algorithms.If(c.size().gt(0), addIndices(c.median()), ee.Image(0).rename('none').selfMask()));
  var v = ee.Algorithms.If(c.size().gt(0),
    img.normalizedDifference(['B5', 'B4']).updateMask(openWater)
       .reduceRegion({reducer: ee.Reducer.median(), geometry: aoi, scale: 20, maxPixels: 1e10})
       .get('nd'),
    null);
  return ee.Feature(null, {month: s.format('YYYY-MM'), ndci_median: v, 'system:time_start': s.millis()});
}));
print(ui.Chart.feature.byFeature(ndciSeries.filter(ee.Filter.notNull(['ndci_median'])),
  'system:time_start', 'ndci_median').setOptions({title: 'Median NDCI in open water, 2023'}));
