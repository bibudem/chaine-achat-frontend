import { NgModule } from '@angular/core';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { BrowserModule } from '@angular/platform-browser';
import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from "./app.component";

//Import material designer
import { NoopAnimationsModule } from "@angular/platform-browser/animations";
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule } from '@angular/material/sort';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatInputModule } from '@angular/material/input';

// import pour multiselect
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import {HttpClient, HttpClientModule, HTTP_INTERCEPTORS} from '@angular/common/http';
import { AuthInterceptor } from './interceptors/auth.interceptor';
//import pour traduction
import { TranslateModule, TranslateLoader } from '@ngx-translate/core';
import { TranslateHttpLoader } from '@ngx-translate/http-loader';
import { NgbNavModule, NgbModule } from '@ng-bootstrap/ng-bootstrap'; 

import { HeaderComponent } from './header/header.component';
import { FooterComponent } from './footer/footer.component';
import { MenuComponent } from './menu/menu.component';
import { AccueilComponent } from './components/admin/accueil/accueil.component';
import { TdmItemsComponent } from './components/usager/pages/tdm-items/tdm-items.component';
import { TdmDecisionComponent } from './components/usager/pages/tdm-decision/tdm-decision.component';
import { AuthCallbackComponent } from './components/auth-callback/auth-callback.component';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { LoginComponent } from './components/login/login.component';
import { LoginRoutingModule } from './components/login/login-routing.module';
import { PageNotFoundComponent } from './components/page-not-found/page-not-found.component';
import { AuthGuard } from "./services/auth-guard.service";
import { AdminGuard } from "./services/admin-guard.service";
import { SuperAdminGuard } from "./services/super-admin-guard.service";
import { EditGuard } from "./services/edit-guard.service";
import { StaffGuard } from "./services/staff-guard.service";
import { registerLocaleData } from '@angular/common';
import localeFr from '@angular/common/locales/fr';
registerLocaleData(localeFr, 'fr');
import { LOCALE_ID } from '@angular/core';
import {DragDropModule} from "@angular/cdk/drag-drop";
import {NotAutoriseComponent} from "./components/not-autorise/not-autorise.component";
import { NgSelectModule } from '@ng-select/ng-select';
import { FondsBudgetaireMaskDirective, IsbnMaskDirective, EmailMaskDirective } from './directives/input-mask.directive';
import { ValidationSaisieDirective } from './directives/validation-saisie.directive';
import { InfobulleDirective } from './directives/infobulle.directive';
import { CourrielUdemDirective } from './directives/courriel-udem.directive';
import { SuggestionsSaisieDirective } from './directives/suggestions-saisie.directive';
import {NotUserComponent} from "./components/not-user/not-user.component";
import {ListFondsComponent} from "./components/configuration/fonds/list-fonds/list-fonds.component";
import {ListBoxModule} from "@syncfusion/ej2-angular-dropdowns";
import { RouterModule } from '@angular/router';
import { ItemsListComponent } from './components/admin/items-list/items-list.component';
import { ItemFormulaireComponent } from './components/admin/item-formulaire/item-formulaire.component';
import { DialogComponent } from './components/dialog/dialog.component';
import { DialogService } from './services/dialog.service';
import { StatutDecisionComponent } from './components/statut-decision/statut-decision.component';
import { RapportsComponent } from './components/admin/rapports/rapports.component';
import { SuivisBibliothequesComponent } from './components/admin/suivis-bibliotheques/suivis-bibliotheques.component';
import { UserLayoutComponent } from './components/usager/user-layout/user-layout.component';
import { UsagerFormulaireComponent } from './components/usager/usager-formulaire/usager-formulaire.component';
import { SuggestionPublicComponent } from './components/usager/pages/suggestion-public/suggestion-public.component';
import { UsagerHomeComponent } from './components/usager/usager-home/usager-home.component';
import { ItemDetailComponent } from './components/admin/item-detail/item-detail.component';
import { ImportComponent } from './components/admin/import/import.component';
import { ImportLogsComponent } from './components/admin/import-logs/import-logs.component';
import { CourrielsComponent } from './components/admin/courriels/courriels.component';
import { NouvelAchatComponent } from './components/usager/pages/nouvel-achat/nouvel-achat.component';
import { ModificationCcolComponent } from './components/usager/pages/modification-ccol/modification-ccol.component';
import { RequeteAccessibiliteComponent } from './components/usager/pages/requete-accessibilite/requete-accessibilite.component';
import { NouvelAbonnementComponent } from './components/usager/pages/nouvel-abonnement/nouvel-abonnement.component';
import { ReponsesListComponent } from './components/admin/reponses/reponses-list.component';
import { ReponsesDetailComponent } from './components/admin/reponses/reponses-detail/reponses-detail.component';
import { FaqComponent } from './components/faq/faq.component';
import { PebTipasaNumeriqueComponent } from './components/usager/pages/peb-tipasa-numerique/peb-tipasa-numerique.component';
import { UsagerProfilComponent } from './components/usager/usager-profil/usager-profil.component';
import { PieceJointeGestionComponent } from './components/shared/piece-jointe-gestion/piece-jointe-gestion.component';
import { PastilleApercuComponent } from './components/shared/pastille-apercu/pastille-apercu.component';
import { FondsRepartitionComponent } from './components/shared/fonds-repartition/fonds-repartition.component';
import { PrixQuantiteComponent } from './components/shared/prix-quantite/prix-quantite.component';
import { FiltreMultiComponent } from './components/shared/filtre-multi/filtre-multi.component';
import { FondsBudgetaireSelectComponent } from './components/shared/fonds-budgetaire-select/fonds-budgetaire-select.component';
import { PieceJointeUploaderComponent } from './components/shared/piece-jointe-uploader/piece-jointe-uploader.component';
import { SuggestionEmbedComponent } from './components/public/suggestion-embed/suggestion-embed.component';
import { AuthPopupComponent } from './components/auth-popup/auth-popup.component';
import { TriSuggestionsComponent } from './components/usager/pages/tri-suggestions/tri-suggestions.component';
import { TauxDevisesComponent } from './components/admin/taux-devises/taux-devises.component';
import { UtilisateursComponent } from './components/configuration/utilisateurs/utilisateurs.component';
import { FondsBudgetairesComponent } from './components/configuration/fonds-budgetaires/fonds-budgetaires.component';
import { BibliothequesComponent } from './components/configuration/bibliotheques/bibliotheques.component';

@NgModule({
  declarations: [
    AppComponent,
    HeaderComponent,
    FooterComponent,
    MenuComponent,
    AccueilComponent,
    TdmItemsComponent,
    TdmDecisionComponent,
    LoginComponent,
    AuthCallbackComponent,
    PageNotFoundComponent,
    NotUserComponent,
    NotAutoriseComponent,
    ListFondsComponent,
    ItemsListComponent,
    ItemFormulaireComponent,
    DialogComponent,
    RapportsComponent,
    SuivisBibliothequesComponent,
    UserLayoutComponent,
    UsagerFormulaireComponent,
    SuggestionPublicComponent,
    UsagerHomeComponent,
    ItemDetailComponent,
    ImportComponent,
    ImportLogsComponent,
    CourrielsComponent,
    TauxDevisesComponent,
    UtilisateursComponent,
    FondsBudgetairesComponent,
    BibliothequesComponent,
    NouvelAchatComponent,
    ModificationCcolComponent,
    RequeteAccessibiliteComponent,
    NouvelAbonnementComponent,
    ReponsesListComponent,
    ReponsesDetailComponent,
    FaqComponent,
    PebTipasaNumeriqueComponent,
    UsagerProfilComponent,
    PieceJointeGestionComponent,
    PastilleApercuComponent,
    FondsRepartitionComponent,
    PrixQuantiteComponent,
    FiltreMultiComponent,
    InfobulleDirective,
    CourrielUdemDirective,
    SuggestionsSaisieDirective,
    FondsBudgetaireSelectComponent,
    PieceJointeUploaderComponent,
    SuggestionEmbedComponent,
    AuthPopupComponent,
    TriSuggestionsComponent,
    FondsBudgetaireMaskDirective,
    IsbnMaskDirective,
    EmailMaskDirective,
    ValidationSaisieDirective,
    StatutDecisionComponent
  ],
    imports: [
        RouterModule,
        BrowserModule,
        LoginRoutingModule,
        AppRoutingModule,
        FormsModule,
        NgSelectModule,
        NgbModule,
        NgbNavModule,
        HttpClientModule,
        TranslateModule.forRoot({
          loader: {
            provide: TranslateLoader,
            useFactory: HttpLoaderFactory,
            deps: [HttpClient]
          }
        }),
        ReactiveFormsModule,
        BrowserAnimationsModule,
        ListBoxModule,
        DragDropModule,
        MatTableModule,
        MatPaginatorModule,
        MatSortModule,
        MatSelectModule,
        MatFormFieldModule,
        MatCheckboxModule,
        NoopAnimationsModule,
        MatInputModule
    ],
  providers: [
    CurrencyPipe,
    DialogService,
    AuthGuard,
    AdminGuard,
    SuperAdminGuard,
    EditGuard,
    StaffGuard,
    { provide: LOCALE_ID, useValue: "fr-FR" },
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }
  ],
  bootstrap: [AppComponent]
})
export class AppModule { }

//fonction ajouté pour la traduction
export function HttpLoaderFactory(http: HttpClient) {
  return new TranslateHttpLoader(http);
}