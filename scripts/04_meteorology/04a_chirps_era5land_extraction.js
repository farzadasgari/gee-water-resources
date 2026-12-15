// https://code.earthengine.google.com/2bb16849931ae389fb7b2400e3d2d1be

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

var pt = LAKE_POINT;
var START = '2022-10-01', END = '2023-10-01';

var chirps = ee.ImageCollection('UCSB-CHC/CHIRPS/V3/DAILY_RNL')
  .filterDate(START, END).select('precipitation'); 
print('CHIRPS v3 daily images:', chirps.size());
print(ui.Chart.image.series({imageCollection: chirps, region: aoi,
    reducer: ee.Reducer.mean(), scale: 5566})
  .setChartType('ColumnChart')
  .setOptions({title: 'Daily precipitation, AOI mean (CHIRPS v3 RNL)', vAxis: {title: 'mm/day'}}));
var dailyP = chirps.map(function (img) {
  var v = img.reduceRegion({reducer: ee.Reducer.mean(), geometry: aoi, scale: 5566}).get('precipitation');
  return ee.Feature(null, {date: img.date().format('YYYY-MM-dd'), precip_mm: v});
});
Export.table.toDrive({collection: dailyP, description: 'Oroville_CHIRPSv3_daily',
  folder: 'GEE_workshop', fileFormat: 'CSV', selectors: ['date', 'precip_mm']});

var era5d = ee.ImageCollection('ECMWF/ERA5_LAND/DAILY_AGGR');
var start0 = ee.Date(START);
var monthly = ee.FeatureCollection(ee.List.sequence(0, 11).map(function (m) {
  var s = start0.advance(m, 'month'), e = s.advance(1, 'month');
  var c = era5d.filterDate(s, e);
  var img = ee.Image.cat([
    c.select('temperature_2m').mean().subtract(273.15).rename('tmean_C'),
    c.select('temperature_2m_min').mean().subtract(273.15).rename('tmin_mean_C'),
    c.select('temperature_2m_max').mean().subtract(273.15).rename('tmax_mean_C'),
    c.select('temperature_2m_min').min().subtract(273.15).rename('tmin_abs_C'),
    c.select('temperature_2m_max').max().subtract(273.15).rename('tmax_abs_C'),
    c.select('total_precipitation_sum').sum().multiply(1000).rename('precip_mm')
  ]);
  var f = ee.Feature(null, img.reduceRegion({reducer: ee.Reducer.mean(), geometry: aoi, scale: 11132}))
    .set({month: s.format('YYYY-MM'), n_days: c.size(), 'system:time_start': s.millis()});

  return ee.Algorithms.If(c.size().gt(0), f,
    ee.Feature(null, {month: s.format('YYYY-MM'), n_days: 0, 'system:time_start': s.millis()}));
}));
print('Monthly ERA5-Land statistics:', monthly);
print(ui.Chart.feature.byFeature(monthly.filter(ee.Filter.gt('n_days', 0)), 'system:time_start',
    ['tmin_mean_C', 'tmean_C', 'tmax_mean_C'])
  .setOptions({title: 'Monthly temperature (ERA5-Land, UTC days)', vAxis: {title: 'deg C'}}));
Export.table.toDrive({collection: monthly, description: 'Oroville_ERA5Land_monthly',
  folder: 'GEE_workshop', fileFormat: 'CSV',
  selectors: ['month', 'n_days', 'tmean_C', 'tmin_mean_C', 'tmax_mean_C', 'tmin_abs_C', 'tmax_abs_C', 'precip_mm']});

function dirFrom(u, v) { return ee.Number(u).atan2(v).multiply(180 / Math.PI).add(180).mod(360); }
print('Test: wind FROM north (u=0, v=-5) -> expect 0:', dirFrom(0, -5));
print('Test: wind FROM west (u=5, v=0) -> expect 270:', dirFrom(5, 0));

var hourly = ee.ImageCollection('ECMWF/ERA5_LAND/HOURLY')
  .filterDate('2023-07-01', '2023-07-08')
  .select(['temperature_2m', 'dewpoint_temperature_2m',
           'u_component_of_wind_10m', 'v_component_of_wind_10m', 'total_precipitation_hourly']);
var met = hourly.map(function (img) {
  var T  = img.select('temperature_2m').subtract(273.15);
  var Td = img.select('dewpoint_temperature_2m').subtract(273.15);
  var u  = img.select('u_component_of_wind_10m');
  var v  = img.select('v_component_of_wind_10m');
  var ws = u.hypot(v).rename('wind_speed_ms');
  var wd = u.atan2(v).multiply(180 / Math.PI).add(180).mod(360).rename('wind_from_deg');

  var es = T.multiply(17.625).divide(T.add(243.04)).exp();
  var ea = Td.multiply(17.625).divide(Td.add(243.04)).exp();
  var rh = ea.divide(es).multiply(100).min(100).rename('rh_pct');
  var p  = img.select('total_precipitation_hourly').multiply(1000).rename('precip_mm');
  return ee.Image(ee.Image.cat([T.rename('t2m_C'), Td.rename('td2m_C'), ws, wd, rh, p])
    .copyProperties(img, ['system:time_start']));
});
print(ui.Chart.image.series({imageCollection: met.select(['t2m_C', 'td2m_C']),
  region: pt, reducer: ee.Reducer.first(), scale: 11132})
  .setOptions({title: 'Hourly 2 m temperature and dew point (UTC)'}));
print(ui.Chart.image.series({imageCollection: met.select(['wind_speed_ms', 'rh_pct']),
  region: pt, reducer: ee.Reducer.first(), scale: 11132})
  .setOptions({title: 'Hourly wind speed and relative humidity'}));

var evap = era5d.filterDate(START, END).select('total_evaporation_sum')
  .map(function (img) {
    return ee.Image(img.multiply(-1000).rename('evap_mm')
      .copyProperties(img, ['system:time_start']));
  });
print(ui.Chart.image.series({imageCollection: evap, region: pt,
  reducer: ee.Reducer.first(), scale: 11132})
  .setOptions({title: 'ERA5-Land total evaporation at the lake point (mm/day, model output)'}));