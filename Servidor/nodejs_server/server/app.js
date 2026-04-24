const express = require("express");
const fs = require("fs");
const path = require("path");
const hbs = require("hbs");
const MySQL = require("./utilsMySQL");

const app = express();
const port = 3000;

const isProxmox = !!process.env.PM2_HOME;

const db = new MySQL();
if (!isProxmox) {
  db.init({
    host: "127.0.0.1",
    port: 3306,
    user: "root",
    password: "root",
    database: "sakila",
  });
} else {
  db.init({
    host: "127.0.0.1",
    port: 3306,
    user: "super",
    password: "1234",
    database: "sakila",
  });
}

// Arxius estàtics (CSS, imatges)
app.use(express.static("public"));
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  res.setHeader(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, proxy-revalidate",
  );
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Surrogate-Control", "no-store");
  next();
});

app.set("views", path.join(__dirname, "views"));
app.set("view engine", "hbs");

hbs.registerPartials(path.join(__dirname, "views", "partials"));

// Llegeix les dades comunes (any, títol, etc.)
function getCommonData() {
  return JSON.parse(
    fs.readFileSync(path.join(__dirname, "data", "common.json"), "utf8"),
  );
}

// Ruta principal: mostra 5 pel·lícules i 5 categories
app.get("/", async (req, res) => {
  try {
    // 5 primeres pel·lícules amb els seus actors
    const moviesRows = await db.query(`
            SELECT
                f.film_id,
                f.title,
                f.release_year,
                COALESCE(
                    GROUP_CONCAT(
                        CONCAT(a.first_name, ' ', a.last_name)
                        ORDER BY a.last_name
                        SEPARATOR ', '
                    ),
                    '-'
                ) AS actors
            FROM film f
            LEFT JOIN film_actor fa ON fa.film_id = f.film_id
            LEFT JOIN actor a ON a.actor_id = fa.actor_id
            GROUP BY f.film_id, f.title, f.release_year
            ORDER BY f.film_id
            LIMIT 5
        `);

    // 5 primeres categories
    const categoriesRows = await db.query(`
            SELECT category_id, name
            FROM category
            ORDER BY category_id
            LIMIT 5
        `);

    const moviesJson = db.table_to_json(moviesRows, {
      film_id: "number",
      title: "string",
      release_year: "number",
      actors: "string",
    });

    const categoriesJson = db.table_to_json(categoriesRows, {
      category_id: "number",
      name: "string",
    });

    res.render("index", {
      movies: moviesJson,
      categories: categoriesJson,
      common: getCommonData(),
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Error consultant la base de dades");
  }
});

// Ruta /movies: mostra les 15 primeres pel·lícules amb actors
app.get("/movies", async (req, res) => {
  try {
    const moviesRows = await db.query(`
            SELECT
                f.film_id,
                f.title,
                f.release_year,
                f.description,
                f.rating,
                f.length,
                COALESCE(
                    GROUP_CONCAT(
                        CONCAT(a.first_name, ' ', a.last_name)
                        ORDER BY a.last_name
                        SEPARATOR ', '
                    ),
                    '-'
                ) AS actors
            FROM film f
            LEFT JOIN film_actor fa ON fa.film_id = f.film_id
            LEFT JOIN actor a ON a.actor_id = fa.actor_id
            GROUP BY f.film_id, f.title, f.release_year, f.description, f.rating, f.length
            ORDER BY f.film_id
            LIMIT 15
        `);

    const moviesJson = db.table_to_json(moviesRows, {
      film_id: "number",
      title: "string",
      release_year: "number",
      description: "string",
      rating: "string",
      length: "number",
      actors: "string",
    });

    res.render("movies", {
      movies: moviesJson,
      common: getCommonData(),
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Error consultant la base de dades");
  }
});

// Ruta /customers: mostra els 25 primers clients amb els seus 5 primers lloguers
app.get("/customers", async (req, res) => {
  try {
    // 25 primers clients
    const customersRows = await db.query(`
            SELECT customer_id, first_name, last_name, email
            FROM customer
            ORDER BY customer_id
            LIMIT 25
        `);

    const customersJson = db.table_to_json(customersRows, {
      customer_id: "number",
      first_name: "string",
      last_name: "string",
      email: "string",
    });

    // Tots els lloguers dels 25 clients
    const ids = customersJson.map((c) => c.customer_id).join(",");
    const rentalsRows = await db.query(`
            SELECT customer_id, rental_id, rental_date, return_date
            FROM rental
            WHERE customer_id IN (${ids})
            ORDER BY customer_id, rental_date
        `);

    const rentalsJson = db.table_to_json(rentalsRows, {
      customer_id: "number",
      rental_id: "number",
      rental_date: "datetime",
      return_date: "datetime",
    });

    // Afegir els 5 primers lloguers a cada client
    customersJson.forEach((customer) => {
      customer.rentals = rentalsJson
        .filter((r) => r.customer_id === customer.customer_id)
        .slice(0, 5);
    });

    res.render("customers", {
      customers: customersJson,
      common: getCommonData(),
    });
  } catch (err) {
    console.error(err);
    res.status(500).send("Error consultant la base de dades");
  }
});

const httpServer = app.listen(port, () => {
  console.log(`http://localhost:${port}`);
  console.log(`http://localhost:${port}/movies`);
  console.log(`http://localhost:${port}/customers`);
});

process.on("SIGINT", async () => {
  await db.end();
  httpServer.close();
  process.exit(0);
});
