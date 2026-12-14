// https://code.earthengine.google.com/df7f16189f0a83e2e89d7c4c4c567d22

exports.aoi = ee.Geometry.Polygon([[
  [-121.505, 39.515], [-121.470, 39.505], [-121.420, 39.505],
  [-121.220, 39.600], [-121.220, 39.880], [-121.680, 39.880],
  [-121.680, 39.620], [-121.550, 39.570], [-121.505, 39.515]
]]);

exports.lakePoint = ee.Geometry.Point([-121.4686, 39.5663]);

exports.lakeZone = function (region) {
  var everWater = ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
    .select('max_extent').unmask(0).eq(1).selfMask()
    .reproject({crs: 'EPSG:32610', scale: 30});
  var big = everWater.connectedPixelCount({maxSize: 1024, eightConnected: true}).gte(1024);
  return everWater.updateMask(big).unmask(0)
    .focalMax({radius: 90, units: 'meters'}).selfMask().clip(region);
};

exports.loadS2 = function (start, end, region, clearThreshold) {
  var thr = clearThreshold || 0.60;
  var csp = ee.ImageCollection('GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED');
  return ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
    .filterBounds(region).filterDate(start, end)
    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 70))
    .linkCollection(csp, ['cs_cdf'])
    .map(function (img) {
      var sr = img.select(['B2', 'B3', 'B4', 'B5', 'B8', 'B11']).multiply(0.0001);
      return ee.Image(sr.updateMask(img.select('cs_cdf').gte(thr))
        .copyProperties(img, ['system:time_start']));
    });
};

exports.addIndices = function (img) {
  return img.addBands([
    img.normalizedDifference(['B3', 'B8']).rename('NDWI'),
    img.normalizedDifference(['B3', 'B11']).rename('MNDWI')
  ]);
};
