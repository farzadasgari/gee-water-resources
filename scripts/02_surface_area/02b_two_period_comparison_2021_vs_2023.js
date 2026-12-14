// https://code.earthengine.google.com/8103b681b8ff2e27e205caf1f8905124

var aoi = ee.Geometry.Polygon([[
  [-121.505, 39.515], [-121.470, 39.505], [-121.420, 39.505],
  [-121.220, 39.600], [-121.220, 39.880], [-121.680, 39.880],
  [-121.680, 39.620], [-121.550, 39.570], [-121.505, 39.515]
]]);

var LAKE_POINT = ee.Geometry.Point([-121.4686, 39.5663]);
Map.centerObject(aoi, 10);
Map.addLayer(aoi, {color: 'red'}, 'AOI', true, 0.25);
Map.addLayer(LAKE_POINT, {color: 'yellow'}, 'Lake point');

var everWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
  .select('max_extent').unmask(0).eq(1).selfMask()
  .reproject({crs: 'EPSG:32610', scale: 30});
var bigObjects = everWater
  .connectedPixelCount({maxSize: 1024, eightConnected: true}).gte(1024);
var lakeZone = everWater.updateMask(bigObjects).unmask(0)
  .focalMax({radius: 90, units: 'meters'}).selfMask().clip(aoi);
Map.addLayer(lakeZone, {palette: ['ffd27f']}, 'Lake zone (JRC max extent + 90 m)', false);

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

var INDEX = 'MNDWI';
var WATER_THRESHOLD = 0.0;
var P1 = {name: 'Drought 2021', start: '2021-09-01', end: '2021-10-31'};
var P2 = {name: 'Full pool 2023', start: '2023-05-15', end: '2023-06-30'};

var c1 = loadS2(P1.start, P1.end, aoi);
var c2 = loadS2(P2.start, P2.end, aoi);

ee.List([c1.size(), c2.size()]).evaluate(function (ns) {
  print('Images per period [P1, P2]:', ns);
  if (ns[0] === 0 || ns[1] === 0) { print('A period has no images.'); return; }

  var w1 = addIndices(c1.median()).select(INDEX).gt(WATER_THRESHOLD).updateMask(lakeZone);
  var w2 = addIndices(c2.median()).select(INDEX).gt(WATER_THRESHOLD).updateMask(lakeZone);

  var change = w1.add(w2.multiply(2)).selfMask().clip(aoi);
  Map.addLayer(change, {min: 1, max: 3, palette: ['d7191c', 'e6a23c', '2c7bb6']},
               'Change (orange = exposed in 2021, flooded in 2023)');

  var pa = ee.Image.pixelArea();
  function areaKm2(mask) {
    return ee.Number(pa.updateMask(mask).reduceRegion({
      reducer: ee.Reducer.sum(), geometry: aoi, scale: 10, maxPixels: 1e10
    }).get('area')).divide(1e6);
  }
  var a1 = areaKm2(w1);
  var a2 = areaKm2(w2);
  print(P1.name + ' area (km2):', a1);
  print(P2.name + ' area (km2):', a2);
  print('Difference (km2):', a2.subtract(a1));
  print('Relative change (%):', a2.subtract(a1).divide(a1).multiply(100));
  print('Bathtub-ring area, class 2 (km2):', areaKm2(change.eq(2)));
});
