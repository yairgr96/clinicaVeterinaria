// ==========================================
// 1. INICIALIZACIÓN Y BASE DE DATOS (localStorage)
// ==========================================
function initDB() {
    if (!localStorage.getItem('usuarios')) {
        const adminUser = [{ usuario: "admin", password: "admin123", email: "admin@vetcan.com" }];
        localStorage.setItem('usuarios', JSON.stringify(adminUser));
    }
    if (!localStorage.getItem('citas')) {
        localStorage.setItem('citas', JSON.stringify([]));
    }
    if (!localStorage.getItem('config')) {
        const defaultMsg = {
            msgWA: "¡Hola! Tu mascota ya está lista para recoger en VetCan.",
            msgEmail: "Su mascota está lista para recoger."
        };
        localStorage.setItem('config', JSON.stringify(defaultMsg));
    }
}
initDB();

// ==========================================
// 2. REFERENCIAS GLOBALES AL DOM
// ==========================================
// Vistas y Modal
const publicView = document.getElementById('public-view');
const adminView = document.getElementById('admin-view');
const btnShowLogin = document.getElementById('btn-show-login');
const modalLogin = document.getElementById('modal-login');
const closeLogin = document.getElementById('close-login');
const formLogin = document.getElementById('form-login');
const btnLogout = document.getElementById('btn-logout');
const linkForgotPass = document.getElementById('link-forgot-pass');

// Formulario de Citas (Público)
const formCita = document.getElementById('form-cita');
const servicioInput = document.getElementById('servicio');
const fechaInput = document.getElementById('fecha');
const horaSelect = document.getElementById('hora'); // Ahora es un select
const feedbackHora = document.getElementById('feedback-hora');
const btnSubmit = document.getElementById('btn-submit');

// Referencias Admin Menu
const menus = {
    dashboard: document.getElementById('menu-dashboard'),
    citas: document.getElementById('menu-citas'),
    config: document.getElementById('menu-config')
};
const panels = {
    dashboard: document.getElementById('panel-dashboard'),
    citas: document.getElementById('panel-citas'),
    config: document.getElementById('panel-config')
};

// ==========================================
// 3. LÓGICA DE DISPONIBILIDAD Y AGENDAMIENTO
// ==========================================

// Configurar fecha mínima (hoy)
const today = new Date().toISOString().split('T')[0];
if(fechaInput) fechaInput.setAttribute('min', today);

// Utilidades de tiempo para calcular bloques de 35 min
const timeToMins = (t) => { const [h, m] = t.split(':'); return parseInt(h)*60 + parseInt(m); };
const minsToTime = (m) => { const h = String(Math.floor(m/60)).padStart(2,'0'); const min = String(m%60).padStart(2,'0'); return `${h}:${min}`; };

// Detectar cambios en el Servicio para habilitar la Fecha
if(servicioInput) {
    servicioInput.addEventListener('change', () => {
        fechaInput.disabled = !servicioInput.value;
        if(!servicioInput.value) {
            fechaInput.value = '';
            horaSelect.innerHTML = '<option value="">Elige fecha y servicio primero</option>';
            horaSelect.disabled = true;
            feedbackHora.textContent = '';
            btnSubmit.disabled = true;
        } else if (fechaInput.value) {
            actualizarHorariosDisponibles();
        }
    });
}

if(fechaInput) {
    fechaInput.addEventListener('change', actualizarHorariosDisponibles);
}

// Función principal que calcula la disponibilidad en tiempo real
function actualizarHorariosDisponibles() {
    const servicio = servicioInput.value;
    const fecha = fechaInput.value;
    
    if(!servicio || !fecha) return;

    const citas = JSON.parse(localStorage.getItem('citas')) || [];
    let slots = [];
    let limiteAlcanzado = false;

    if (servicio === 'consulta') {
        // Consultas: Bloques de 35 min desde 9:00 (540 min) hasta 17:25 (1045 min)
        const citasDia = citas.filter(c => c.fecha === fecha && c.servicio === 'consulta' && c.estado !== 'cancelada');
        
        for (let m = 540; m <= 1045; m += 35) {
            const slotStart = m;
            const slotEnd = m + 35;
            
            // Verificar si este bloque choca con una cita existente
            const overlap = citasDia.some(cita => {
                const cStart = timeToMins(cita.hora);
                const cEnd = cStart + 35;
                return slotStart < cEnd && slotEnd > cStart;
            });
            if (!overlap) slots.push(minsToTime(m));
        }
    } else if (servicio === 'estetica') {
        // Estética: Límite de 6 por día
        const citasDia = citas.filter(c => c.fecha === fecha && c.servicio === 'estetica' && c.estado !== 'cancelada');
        if (citasDia.length >= 6) {
            limiteAlcanzado = true;
        } else {
            // Horarios sugeridos si no se ha alcanzado el límite
            slots = ["09:00", "11:00", "13:00", "15:00", "17:00"];
        }
    }

    // Filtrar horas que ya pasaron si la fecha seleccionada es hoy
    if (fecha === today) {
        const now = new Date();
        const currentMins = now.getHours() * 60 + now.getMinutes();
        slots = slots.filter(slot => timeToMins(slot) > currentMins);
    }

    // Actualizar la interfaz (Feedback visual)
    horaSelect.innerHTML = '<option value="">Selecciona una hora</option>';
    horaSelect.disabled = false;
    btnSubmit.disabled = true;

    if (limiteAlcanzado) {
        feedbackHora.textContent = "❌ Límite diario de estética alcanzado (6/6). Elige otra fecha.";
        feedbackHora.style.color = "var(--danger)";
        horaSelect.disabled = true;
    } else if (slots.length === 0) {
        feedbackHora.textContent = "❌ No hay horarios disponibles para esta fecha.";
        feedbackHora.style.color = "var(--danger)";
        horaSelect.disabled = true;
    } else {
        feedbackHora.textContent = "✅ " + slots.length + " horarios disponibles.";
        feedbackHora.style.color = "var(--success)";
        slots.forEach(s => {
            horaSelect.innerHTML += `<option value="${s}">${s}</option>`;
        });
    }
}

// Habilitar el botón de envío solo cuando se elige una hora válida
if(horaSelect) {
    horaSelect.addEventListener('change', () => {
        btnSubmit.disabled = !horaSelect.value;
    });
}

// Guardar Cita
if(formCita) {
    formCita.addEventListener('submit', (e) => {
        e.preventDefault();

        // 1. Guardar la hora que el usuario eligió antes de re-validar
        const horaSeleccionada = horaSelect.value;

        // 2. Doble validación (esto regenera el select y borra la selección temporalmente)
        actualizarHorariosDisponibles();

        // 3. Comprobar si la hora que guardamos sigue existiendo en las nuevas opciones
        let sigueDisponible = false;
        for (let i = 0; i < horaSelect.options.length; i++) {
            if (horaSelect.options[i].value === horaSeleccionada && horaSeleccionada !== "") {
                sigueDisponible = true;
                break;
            }
        }

        // Si ya no está disponible o el select se bloqueó, mostramos el error y detenemos el proceso
        if(horaSelect.disabled || !sigueDisponible) {
            alert("Lo sentimos, este horario acaba de ser ocupado o ya no es válido.");
            return;
        }

        // 4. Restauramos el valor en el select para guardarlo en la base de datos
        horaSelect.value = horaSeleccionada;

        const cita = {
            id: 'cita_' + Date.now(),
            dueno: document.getElementById('nombreDueño').value,
            telefono: document.getElementById('telefono').value,
            email: document.getElementById('email').value,
            mascota: document.getElementById('mascota').value,
            servicio: servicioInput.value,
            fecha: fechaInput.value,
            hora: horaSelect.value,
            contexto: document.getElementById('contexto').value,
            estado: 'pendiente',
            notificaciones: { correoEnviado: false, whatsappEnviado: false }
        };

        let citas = JSON.parse(localStorage.getItem('citas'));
        citas.push(cita);
        localStorage.setItem('citas', JSON.stringify(citas));

        // Mostrar mensaje de éxito
        const msgDiv = document.getElementById('cita-mensaje');
        msgDiv.innerHTML = `<strong>¡Cita confirmada!</strong> Te esperamos el ${cita.fecha} a las ${cita.hora}.<br><br><em>⏰ Recuerda: Debes llegar 15 minutos antes de tu cita o podrías perder tu lugar.</em>`;
        msgDiv.className = "msg msg-success";
        msgDiv.classList.remove('hidden');

        // Resetear formulario y estados
        formCita.reset();
        fechaInput.disabled = true;
        horaSelect.disabled = true;
        btnSubmit.disabled = true;
        feedbackHora.textContent = '';
        
        // Simulación consola
        console.log(`%c[SIMULACIÓN CONFIRMACIÓN CREADA]`, 'color: purple; font-weight: bold;');
        console.log(`Enviando WhatsApp/Correo a ${cita.dueno}: \n"Tu cita para ${cita.servicio} está confirmada para el ${cita.fecha} a las ${cita.hora}. \n⏰ IMPORTANTE: Debes llegar 15 minutos antes."`);

        setTimeout(() => msgDiv.classList.add('hidden'), 8000);
        
        // Refrescar el admin si se agenda mientras la sesión está abierta
        if (typeof loadDashboard === "function") loadDashboard();
        if (typeof loadCitas === "function") loadCitas();
    });
}

// ==========================================
// 4. AUTENTICACIÓN Y ACCESOS
// ==========================================
if(btnShowLogin) btnShowLogin.addEventListener('click', () => modalLogin.classList.remove('hidden'));
if(closeLogin) closeLogin.addEventListener('click', () => modalLogin.classList.add('hidden'));

if(formLogin) {
    formLogin.addEventListener('submit', (e) => {
        e.preventDefault();
        const user = document.getElementById('login-user').value;
        const pass = document.getElementById('login-pass').value;
        
        let usuarios = JSON.parse(localStorage.getItem('usuarios'));
        const validUser = usuarios.find(u => u.usuario === user && u.password === pass);

        if (validUser) {
            modalLogin.classList.add('hidden');
            publicView.classList.add('hidden');
            adminView.classList.remove('hidden');
            formLogin.reset();
            loadDashboard(); // Cargar datos del panel admin
        } else {
            alert("Credenciales incorrectas");
        }
    });
}

if(btnLogout) {
    btnLogout.addEventListener('click', () => {
        adminView.classList.add('hidden');
        publicView.classList.remove('hidden');
    });
}

if(linkForgotPass) {
    linkForgotPass.addEventListener('click', (e) => {
        e.preventDefault();
        const emailPrompt = prompt("Ingresa tu correo de administrador para restablecer la contraseña (admin@vetcan.com):");
        let usuarios = JSON.parse(localStorage.getItem('usuarios'));
        const admin = usuarios[0];

        if (emailPrompt === admin.email) {
            const newPass = Math.random().toString(36).slice(-8);
            admin.password = newPass;
            localStorage.setItem('usuarios', JSON.stringify(usuarios));
            alert(`[SIMULACIÓN CORREO] Nueva contraseña generada: ${newPass}\nCámbiala en el panel de Configuración.`);
            modalLogin.classList.add('hidden');
        } else {
            alert("Correo no encontrado en el sistema.");
        }
    });
}

// ==========================================
// 5. NAVEGACIÓN DEL PANEL ADMIN
// ==========================================
function switchPanel(panelName) {
    Object.values(panels).forEach(p => p.classList.add('hidden'));
    Object.values(menus).forEach(m => m.classList.remove('active'));
    
    panels[panelName].classList.remove('hidden');
    menus[panelName].classList.add('active');

    if(panelName === 'dashboard') loadDashboard();
    if(panelName === 'citas') loadCitas();
    if(panelName === 'config') loadConfig();
}

if(menus.dashboard) menus.dashboard.addEventListener('click', () => switchPanel('dashboard'));
if(menus.citas) menus.citas.addEventListener('click', () => switchPanel('citas'));
if(menus.config) menus.config.addEventListener('click', () => switchPanel('config'));

// ==========================================
// 6. DASHBOARD (Estadísticas y Gráfico)
// ==========================================
function loadDashboard() {
    const citas = JSON.parse(localStorage.getItem('citas')) || [];
    const todayStr = new Date().toISOString().split('T')[0];

    let hoy = 0, pendientes = 0, completadas = 0;

    citas.forEach(c => {
        if (c.fecha === todayStr) hoy++;
        if (c.estado === 'pendiente') pendientes++;
        if (c.estado === 'completada') completadas++;
    });

    const statHoy = document.getElementById('stat-hoy');
    const statPendientes = document.getElementById('stat-pendientes');
    const statCompletadas = document.getElementById('stat-completadas');
    
    if(statHoy) statHoy.textContent = hoy;
    if(statPendientes) statPendientes.textContent = pendientes;
    if(statCompletadas) statCompletadas.textContent = completadas;

    renderChart(citas);
}

function renderChart(citas) {
    const chart = document.getElementById('bar-chart');
    if(!chart) return;
    chart.innerHTML = ''; 
    
    let dateCounts = {};
    for (let i = 0; i < 5; i++) {
        let d = new Date();
        d.setDate(d.getDate() + i);
        let dateStr = d.toISOString().split('T')[0];
        let label = `${d.getDate()}/${d.getMonth()+1}`;
        dateCounts[dateStr] = { label: label, count: 0 };
    }

    citas.forEach(c => {
        if(dateCounts[c.fecha] && c.estado !== 'cancelada') {
            dateCounts[c.fecha].count++;
        }
    });

    const maxCount = Math.max(...Object.values(dateCounts).map(d => d.count), 5);

    for (let key in dateCounts) {
        const data = dateCounts[key];
        const heightPct = (data.count / maxCount) * 100;
        
        const col = document.createElement('div');
        col.className = 'bar-col';
        col.innerHTML = `
            <div style="font-size:0.8rem; color:var(--primary-color)">${data.count}</div>
            <div class="bar" style="height: ${heightPct}px; min-height: 5px;"></div>
            <div class="bar-label">${data.label}</div>
        `;
        chart.appendChild(col);
    }
}

// ==========================================
// 7. GESTIÓN DE CITAS (Tabla Admin)
// ==========================================
function loadCitas() {
    const citas = JSON.parse(localStorage.getItem('citas')) || [];
    const tbody = document.getElementById('tabla-citas-body');
    const inputBuscador = document.getElementById('buscar-mascota');
    
    if(!tbody) return;
    
    // Obtener lo que el usuario escribió (en minúsculas para que sea fácil comparar)
    const filtro = inputBuscador ? inputBuscador.value.toLowerCase() : '';
    
    tbody.innerHTML = '';
    // Ordenar por fecha y hora
    citas.sort((a, b) => new Date(a.fecha + 'T' + a.hora) - new Date(b.fecha + 'T' + b.hora));

    // Filtrar citas si hay algo escrito en el buscador
    const citasFiltradas = citas.filter(cita => cita.mascota.toLowerCase().includes(filtro));

    citasFiltradas.forEach(cita => {
        const tr = document.createElement('tr');
        
        let selectEstado = `
            <select class="status-select" onchange="cambiarEstado('${cita.id}', this.value)">
                <option value="pendiente" ${cita.estado === 'pendiente' ? 'selected' : ''}>Pendiente</option>
                <option value="completada" ${cita.estado === 'completada' ? 'selected' : ''}>Completada</option>
                <option value="cancelada" ${cita.estado === 'cancelada' ? 'selected' : ''}>Cancelada</option>
            </select>
        `;

        // REGLA ORIGINAL: El botón solo aparece para Estética si está pendiente
        let btnListo = cita.servicio === 'estetica' && cita.estado === 'pendiente' 
            ? `<button class="btn btn-success btn-sm" onclick="marcarListo('${cita.id}')" style="margin-right: 5px;" title="Marcar como listo para recoger"><i class="fas fa-bell"></i></button>` 
            : '';
        
        let btnEliminar = `<button class="btn btn-danger btn-sm" onclick="eliminarCita('${cita.id}')"><i class="fas fa-trash"></i></button>`;

        tr.innerHTML = `
            <td>${cita.fecha} <br> <small>${cita.hora}</small></td>
            <td><strong>${cita.dueno}</strong> <br> <i class="fas fa-paw"></i> ${cita.mascota}</td>
            <td>${cita.servicio === 'estetica' ? 'Estética' : 'Veterinaria'}</td>
            <td><small>${cita.contexto}</small></td>
            <td>${cita.telefono} <br> <small>${cita.email}</small></td>
            <td>${selectEstado}</td>
            <td>${btnListo} ${btnEliminar}</td>
        `;
        tbody.appendChild(tr);
    });
}

// Funciones globales expuestas para los botones de la tabla
window.cambiarEstado = function(id, nuevoEstado) {
    let citas = JSON.parse(localStorage.getItem('citas'));
    let cita = citas.find(c => c.id === id);
    if(cita) {
        cita.estado = nuevoEstado;
        localStorage.setItem('citas', JSON.stringify(citas));
        loadDashboard();
    }
};

window.eliminarCita = function(id) {
    if(confirm('¿Estás seguro de eliminar esta cita?')) {
        let citas = JSON.parse(localStorage.getItem('citas'));
        citas = citas.filter(c => c.id !== id);
        localStorage.setItem('citas', JSON.stringify(citas));
        loadCitas();
        loadDashboard();
    }
};

// REGLA ORIGINAL: La función vuelve a validar que sea de estética
window.marcarListo = function(id) {
    let citas = JSON.parse(localStorage.getItem('citas'));
    let cita = citas.find(c => c.id === id);
    
    if(cita && cita.servicio === 'estetica') {
        let config = JSON.parse(localStorage.getItem('config'));
        
        console.log(`%c[SIMULACIÓN - CORREO]`, 'color: blue; font-weight: bold;');
        console.log(`Enviando correo a ${cita.email}: \n"Hola ${cita.dueno}, ${config.msgEmail} (Mascota: ${cita.mascota})"`);
        
        console.log(`%c[SIMULACIÓN - WHATSAPP]`, 'color: green; font-weight: bold;');
        console.log(`Mensaje enviado al ${cita.telefono}: \n"${config.msgWA}"`);

        alert("Notificaciones simuladas enviadas (Revisa la consola de tu navegador).");

        cita.estado = 'completada';
        cita.notificaciones.correoEnviado = true;
        cita.notificaciones.whatsappEnviado = true;
        localStorage.setItem('citas', JSON.stringify(citas));
        
        loadCitas();
        loadDashboard();
    }
};

// ==========================================
// 8. CONFIGURACIÓN DEL SISTEMA
// ==========================================
function loadConfig() {
    let config = JSON.parse(localStorage.getItem('config'));
    const configWa = document.getElementById('config-wa');
    const configEmail = document.getElementById('config-email');
    if(configWa) configWa.value = config.msgWA;
    if(configEmail) configEmail.value = config.msgEmail;
}

const formChangePass = document.getElementById('form-change-pass');
if(formChangePass) {
    formChangePass.addEventListener('submit', (e) => {
        e.preventDefault();
        const newPass = document.getElementById('new-pass').value;
        let usuarios = JSON.parse(localStorage.getItem('usuarios'));
        usuarios[0].password = newPass;
        localStorage.setItem('usuarios', JSON.stringify(usuarios));
        alert('Contraseña actualizada correctamente.');
        formChangePass.reset();
    });
}

const formConfigMsg = document.getElementById('form-config-msg');
if(formConfigMsg) {
    formConfigMsg.addEventListener('submit', (e) => {
        e.preventDefault();
        const wa = document.getElementById('config-wa').value;
        const email = document.getElementById('config-email').value;
        let config = { msgWA: wa, msgEmail: email };
        localStorage.setItem('config', JSON.stringify(config));
        alert('Mensajes de notificación actualizados.');
    });
}