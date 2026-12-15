var c2 = ee.Image('projects/YOUR_PROJECT/assets/oroville_c2rcc_20230712');
print('Uploaded bands:', c2.bandNames());

c2 = c2.rename(['conc_chl', 'conc_tsm', 'iop_adg', 'c2rcc_flags']);

Map.addLayer(c2.select('conc_chl'), {min: 0, max: 10,
  palette: ['2166ac', 'f7f7f7', '1a9850']}, 'C2RCC conc_chl (mg m-3)');