// https://code.earthengine.google.com/5731eb912d2ef90c512c6420866b6101

var point = ee.Geometry.Point([-121.4686, 39.5663]);

var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(point)
  .filterDate('2023-06-01', '2023-06-30')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20));

print('Number of images:', s2.size()); 

var img = s2.sort('CLOUDY_PIXEL_PERCENTAGE').first();
print('Least cloudy scene:', img);
print('Acquisition date:', img.date().format('YYYY-MM-dd'));

Map.centerObject(point, 11);
Map.addLayer(img, {bands: ['B4', 'B3', 'B2'], min: 0, max: 3000}, 'True colour');
Map.addLayer(img, {bands: ['B8', 'B4', 'B3'], min: 0, max: 4000}, 'False colour (NIR)', false);

var meanRefl = img.select(['B3', 'B8']).multiply(0.0001)
  .reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: point.buffer(500),
    scale: 10
  });
print('Mean reflectance (0-1) in a 500 m buffer:', meanRefl);
