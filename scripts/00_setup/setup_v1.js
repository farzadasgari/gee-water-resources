// https://code.earthengine.google.com/53d638a6483617ecc75506f80394a7ca

exports.lakePoint = ee.Geometry.Point([-121.4686, 39.5663]);

exports.lakeOutline = function (point, searchRadiusM) {
  var box = point.buffer(searchRadiusM || 35000).bounds();
  return ee.Image('JRC/GSW1_4/GlobalSurfaceWater')
    .select('max_extent').eq(1).selfMask()
    .reduceToVectors({geometry: box, scale: 30, geometryType: 'polygon',
                      eightConnected: true, maxPixels: 1e10})
    .filterBounds(point)
    .geometry();
};

exports.aoiFromOutline = function (outline) {
  return outline.bounds().buffer(1000).bounds();
};

exports.lakeZone = function (outline, region) {
  return ee.Image(1).clip(outline).unmask(0)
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
