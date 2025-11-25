// --- 1. Inicialización de la Web App ---
function doGet() {
  return HtmlService.createTemplateFromFile('Index') // Asegúrate que tu archivo HTML se llame 'Index'
    .evaluate()
    .setTitle('Editor DXF/SVG/CAD')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

// --- 2. Manejador de Subida (Conectado a google.script.run) ---
function handleFileUpload(data) {
  try {
    const fileName = data.filename;
    const fileBase64 = data.file;
    const fileType = fileName.split('.').pop().toLowerCase();
    
    // 1. Decodificar el contenido
    const decodedBlob = Utilities.newBlob(Utilities.base64Decode(fileBase64), 'application/octet-stream', fileName);
    const fileContent = decodedBlob.getDataAsString();

    // 2. Guardar copia de seguridad en Drive (Robustez)
    let fileId = "No guardado";
    try {
      const savedFile = DriveApp.getRootFolder().createFile(decodedBlob);
      fileId = savedFile.getId();
    } catch (err) {
      console.log("No se pudo guardar en Drive, pero continuamos procesando: " + err);
    }

    // 3. Procesar según el tipo
    let elements = [];
    if (fileType === 'dxf') {
      elements = parseDXF(fileContent);
    } else if (fileType === 'svg') {
      elements = extractSVGElements(fileContent);
    }

    return {
      success: true,
      fileId: fileId,
      content: { elements: elements }, // Estructura que espera el HTML
      fileName: fileName
    };

  } catch (error) {
    return {
      success: false,
      error: error.toString()
    };
  }
}

// --- 3. Manejador de Exportación ---
function handleExport(data) {
  return {
    success: true,
    content: data.svgContent,
    fileName: data.fileName || 'dibujo.svg'
  };
}

// --- 4. PARSEADOR DXF (Mejorado para LWPOLYLINE) ---
function parseDXF(text) {
  var lines = text.split(/\r?\n/);
  var elements = [];
  var currentEntity = null;
  var parsingEntity = false;
  
  // Variables temporales para polilíneas y líneas
  var points = [];
  var tempObj = {};

  for (var i = 0; i < lines.length; i++) {
    var code = lines[i].trim();
    var value = lines[i+1] ? lines[i+1].trim() : '';

    if (code === '0') {
      // -- FINALIZAR ENTIDAD ANTERIOR --
      if (currentEntity === 'LWPOLYLINE' && points.length > 1) {
        // Convertir polilínea en segmentos de líneas individuales para SVG
        for (var j = 0; j < points.length - 1; j++) {
          elements.push({
            type: 'line',
            x1: points[j].x,
            y1: points[j].y,
            x2: points[j+1].x,
            y2: points[j+1].y,
            stroke: '#000000',
            'stroke-width': 1
          });
        }
        // Si la polilínea está cerrada (Flag 70), conectar último con primero
        // (Simplificado: asumiendo cerrada para visualización arquitectónica)
        if (points.length > 2) {
           elements.push({
            type: 'line',
            x1: points[points.length-1].x,
            y1: points[points.length-1].y,
            x2: points[0].x,
            y2: points[0].y,
            stroke: '#000000',
            'stroke-width': 1
          });
        }
      } else if (currentEntity === 'LINE') {
        elements.push(tempObj);
      } else if (currentEntity === 'CIRCLE') {
        elements.push(tempObj);
      }

      // -- INICIAR NUEVA ENTIDAD --
      if (value === 'LWPOLYLINE') {
        parsingEntity = true;
        currentEntity = 'LWPOLYLINE';
        points = [];
      } else if (value === 'LINE') {
        parsingEntity = true;
        currentEntity = 'LINE';
        tempObj = { type: 'line', stroke: '#000', 'stroke-width': 1 };
      } else if (value === 'CIRCLE') {
        parsingEntity = true;
        currentEntity = 'CIRCLE';
        tempObj = { type: 'circle', stroke: '#000', fill: 'none', 'stroke-width': 1 };
      } else if (value === 'ENDSEC') {
        parsingEntity = false;
      } else {
        parsingEntity = false; // Ignorar otras entidades por ahora
        currentEntity = null;
      }
    } else if (parsingEntity) {
      // -- LEER DATOS --
      if (currentEntity === 'LWPOLYLINE') {
        if (code === '10') points.push({ x: parseFloat(value), y: 0 });
        // Invertimos Y (* -1) porque DXF apunta arriba y SVG apunta abajo
        if (code === '20' && points.length > 0) points[points.length - 1].y = parseFloat(value) * -1;
      } 
      else if (currentEntity === 'LINE') {
        if (code === '10') tempObj.x1 = parseFloat(value);
        if (code === '20') tempObj.y1 = parseFloat(value) * -1;
        if (code === '11') tempObj.x2 = parseFloat(value);
        if (code === '21') tempObj.y2 = parseFloat(value) * -1;
      }
      else if (currentEntity === 'CIRCLE') {
        if (code === '10') tempObj.cx = parseFloat(value);
        if (code === '20') tempObj.cy = parseFloat(value) * -1;
        if (code === '40') tempObj.r = parseFloat(value);
      }
    }
    i++; // Saltar la línea del valor ya leída
  }
  
  return elements;
}

// --- 5. PARSEADOR SVG (Básico) ---
function extractSVGElements(svgContent) {
  const elements = [];
  
  // Extraer líneas simples usando Regex
  const lineMatches = svgContent.match(/<line[^>]*>/g) || [];
  lineMatches.forEach(line => {
    let el = { type: 'line', stroke: '#000', 'stroke-width': 1 };
    let x1 = line.match(/x1="([^"]*)"/);
    let y1 = line.match(/y1="([^"]*)"/);
    let x2 = line.match(/x2="([^"]*)"/);
    let y2 = line.match(/y2="([^"]*)"/);
    
    if (x1 && y1 && x2 && y2) {
      el.x1 = parseFloat(x1[1]); el.y1 = parseFloat(y1[1]);
      el.x2 = parseFloat(x2[1]); el.y2 = parseFloat(y2[1]);
      elements.push(el);
    }
  });
  
  return elements;
}
