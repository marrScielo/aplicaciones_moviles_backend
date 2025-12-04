const express = require("express");
const mysql = require("mysql2");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
require("dotenv").config();

const app = express();
const PUERTO = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const conexion = mysql.createConnection({
  host: process.env.DB_HOST,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
});

app.listen(PUERTO, () => console.log("Servidor corriendo en el puerto " + PUERTO));

conexion.connect((error) => {
  if (error) throw error;
  console.log("Conexión exitosa a la base de datos");
});

app.get("/", (req, res) => res.send("Bienvenido a mi API REST"));


app.post("/register", (req, res) => {
    const usuario = {
        email: req.body.email,
        password: req.body.password,
        nombreyapellido: req.body.nombreyapellido
    };

    const sql = "INSERT INTO usuarios SET ?";
    conexion.query(sql, usuario, (error) => {
        if (error) return res.status(500).json({ ok: false, message: error.message });

        res.json({ ok: true, message: "Usuario registrado correctamente" });
    });
});




app.post("/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ ok: false, message: "Faltan datos" });
  }

  const sql = "SELECT * FROM usuarios WHERE email = ? LIMIT 1";
  conexion.query(sql, [email], (err, rows) => {
    if (err) return res.status(500).json({ ok: false, message: err.message });
    if (!rows.length) return res.status(401).json({ ok: false, message: "Usuario no encontrado" });

    const user = rows[0];
    if (user.password !== password) {
      return res.status(401).json({ ok: false, message: "Contraseña incorrecta" });
    }

    

    res.json({
      ok: true,
      message: "Login correcto",
      usuario: {
        id: user.id,
        email: user.email,
        nombreyapellido: user.nombreyapellido, 
      },
      
    });
  });
});





// ------- Middleware de auth + ejemplo de ruta protegida -------
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.replace("Bearer ", "");
  if (!token) return res.status(401).json({ ok: false, message: "Token requerido" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ ok: false, message: "Token inválido" });
  }
}

app.get("/perfil", auth, (req, res) => {
  res.json({ ok: true, user: req.user });
});

// GET /temas -> lista de temas
app.get("/temas", (req, res) => {
  conexion.query("SELECT id, nombre FROM temas ORDER BY nombre", (err, rows) => {
    if (err) return res.status(500).json({ ok:false, message: err.message });
    res.json({ ok:true, data: rows });
  });
});

// Ruta para obtener el cuestionario de un Módulo específico
app.get("/quiz/:moduloId", (req, res) => {
    // 1. Obtener el ID del Módulo de los parámetros de la URL
    const moduloId = Number(req.params.moduloId || 0);
    if (!moduloId) return res.status(400).json({ ok: false, message: "Falta moduloId" });

    // 2. Consulta para obtener el tema_id, preguntas y opciones en un solo paso (o en dos si prefieres la estructura actual)

    // Opción A: Consulta en dos pasos (mantiene la lógica de tu API actual, más fácil de depurar)
    const qTema = "SELECT id FROM temas WHERE modulo_id = ? LIMIT 1";
    conexion.query(qTema, [moduloId], (err, temaRows) => {
        if (err) return res.status(500).json({ ok: false, message: err.message });
        if (!temaRows.length) return res.status(404).json({ ok: false, message: "Tema no encontrado para este módulo" });

        const temaId = temaRows[0].id;
        
        // El resto es casi idéntico a tu lógica original, usando el temaId encontrado:
        const qPreg = "SELECT id, enunciado, nro FROM preguntas WHERE tema_id=? ORDER BY nro";
        conexion.query(qPreg, [temaId], (err2, pregRows) => {
            if (err2) return res.status(500).json({ ok: false, message: err2.message });
            if (!pregRows.length) return res.json({ ok: true, data: [] });

            const ids = pregRows.map(p => p.id);
            if (ids.length === 0) return res.json({ ok: true, data: [] }); // No hay preguntas
            
            const qOpc = "SELECT id, pregunta_id, texto, es_correcta FROM opciones WHERE pregunta_id IN (?) ORDER BY pregunta_id, id";
            conexion.query(qOpc, [ids], (err3, opcRows) => {
                if (err3) return res.status(500).json({ ok: false, message: err3.message });

                // Agrupación de Opciones en Preguntas (Tu lógica es perfecta)
                const mapa = {};
                pregRows.forEach(p => mapa[p.id] = { id: p.id, enunciado: p.enunciado, nro: p.nro, opciones: [] });
                opcRows.forEach(o => mapa[o.pregunta_id].opciones.push({ id:o.id, texto:o.texto, es_correcta: !!o.es_correcta }));

                res.json({ ok: true, data: Object.values(mapa) });
            });
        });
    });
});

app.get("/categorias", (req, res) => {
  const sql = "SELECT id, nombre FROM categorias ORDER BY id";
  conexion.query(sql, (err, rows) => {
    if (err) return res.status(500).json({ ok: false, message: err.message });
    res.json({ ok: true, data: rows });
  });
});

app.get("/categorias/:id/modulos", (req, res) => {
  const categoriaId = req.params.id;
  const sql = `
    SELECT id, nombre, descripcion,imagen
    FROM modulos 
    WHERE categoria_id = ?`;
  conexion.query(sql, [categoriaId], (err, rows) => {
    if (err) return res.status(500).json({ ok: false, message: err.message });
    res.json({ ok: true, data: rows });
  });
});

// Obtener detalles del módulo
app.get("/modulos/:id/detalles", (req, res) => {
  const moduloId = req.params.id;

  const sql = `
    SELECT id, titulo, contenido, imagen, orden
    FROM modulo_detalles
    WHERE modulo_id = ?
    ORDER BY orden ASC
  `;

  conexion.query(sql, [moduloId], (err, rows) => {
    if (err) return res.status(500).json({ ok: false, message: err.message });

    res.json({ ok: true, data: rows });
  });
});

// Obtener información del módulo (qué es y por qué es importante)
app.get("/modulos/:id/info", (req, res) => {
  const moduloId = req.params.id;

  const sql = `
    SELECT que_es, porque_importante
    FROM modulo_info
    WHERE modulo_id = ?
    LIMIT 1
  `;

  conexion.query(sql, [moduloId], (err, rows) => {
    if (err) return res.status(500).json({ ok: false, message: err.message });

    if (!rows.length) {
      return res.json({ ok: true, data: null });
    }

    res.json({ ok: true, data: rows[0] });
  });
});











