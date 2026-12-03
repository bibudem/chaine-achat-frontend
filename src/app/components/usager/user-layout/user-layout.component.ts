import { Component, HostListener, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { ReponsesService } from '../../../services/reponses.service';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-user-layout',
  templateUrl: './user-layout.component.html',
  styleUrls: ['./user-layout.component.css']
})
export class UserLayoutComponent implements OnInit {
  userName  = '';
  initiales = '';
  userOpen  = false;
  formsOpen = false;
  /** Suggestions publiques en attente de tri (pastille du bouton « Tri ») — équipe TechDoc. */
  aTrier    = 0;

  currentLang: string = localStorage.getItem('lang') ?? 'fr';
  currentYear: number = new Date().getFullYear();

  constructor(
    public  authService: AuthService,
    private translate:   TranslateService,
    private router:      Router,
    private reponsesService: ReponsesService
  ) {}

  ngOnInit(): void {
    const prenom = sessionStorage.getItem('prenomAdmin') ?? '';
    const nom    = sessionStorage.getItem('nomAdmin')    ?? '';
    this.userName  = `${prenom} ${nom}`.trim();
    this.initiales = `${prenom.charAt(0)}${nom.charAt(0)}`.toUpperCase();
    this.translate.use(this.currentLang);

    if (this.authService.canTrier) {
      this.rafraichirATrier();
      // Rafraîchie à chaque navigation : le compteur baisse dès qu'une suggestion est triée.
      this.router.events.pipe(filter(e => e instanceof NavigationEnd))
        .subscribe(() => this.rafraichirATrier());
    }
  }

  private rafraichirATrier(): void {
    this.reponsesService.compterATrier().subscribe({
      next: n => this.aTrier = n,
      error: () => {}   // non bloquant : la pastille reste simplement à sa dernière valeur
    });
  }

  toggleUser(event: Event): void {
    event.stopPropagation();
    this.userOpen  = !this.userOpen;
    this.formsOpen = false;
  }

  toggleForms(event: Event): void {
    event.stopPropagation();
    this.formsOpen = !this.formsOpen;
    this.userOpen  = false;
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.userOpen  = false;
    this.formsOpen = false;
  }

  switchLanguage(lang: string): void {
    this.currentLang = lang;
    this.translate.use(lang);
    localStorage.setItem('lang', lang);
  }

  async logout(): Promise<void> {
    await this.authService.logout();
  }
}